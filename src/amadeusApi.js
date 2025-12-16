// Amadeus API utility functions for flight and hotel searches
import config from './config';

let accessToken = null;
let tokenExpiry = null;

/**
 * Get the Amadeus API base URL (production or test)
 */
function getApiBaseUrl() {
  // Use production API (not test)
  return process.env.REACT_APP_AMADEUS_API_BASE_URL || 'https://api.amadeus.com';
}

/**
 * Get Amadeus OAuth access token
 */
async function getAccessToken() {
  // Check if we have a valid token
  if (accessToken && tokenExpiry && Date.now() < tokenExpiry) {
    return accessToken;
  }

  const clientId = config.amadeusApiKey || process.env.REACT_APP_AMADEUS_API_KEY;
  const clientSecret = config.amadeusClientSecret || process.env.REACT_APP_AMADEUS_CLIENT_SECRET;

  if (!clientId) {
    throw new Error('Amadeus API Client ID not found. Please add REACT_APP_AMADEUS_API_KEY to your .env file.');
  }

  if (!clientSecret) {
    throw new Error('Amadeus API Client Secret not found. Please add REACT_APP_AMADEUS_CLIENT_SECRET to your .env file and restart your development server.');
  }

  // Debug: Log that we have both credentials (without showing the actual values)
  console.log('Amadeus Auth: Using Client ID:', clientId ? `${clientId.substring(0, 10)}...` : 'MISSING');
  console.log('Amadeus Auth: Using Client Secret:', clientSecret ? `${clientSecret.substring(0, 10)}...` : 'MISSING');

  // Get API base URL
  const apiBaseUrl = getApiBaseUrl();
  console.log('Amadeus Auth: Using API Base URL:', apiBaseUrl);
  
  // Make authentication request
  const response = await fetch(`${apiBaseUrl}/v1/security/oauth2/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret
    })
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const errorMsg = errorData.error_description || errorData.error || `HTTP ${response.status}`;
    const currentApiBaseUrl = apiBaseUrl; // Store in const for ESLint
    
    // Provide detailed error messages
    if (response.status === 401 || response.status === 403) {
      throw new Error(`Authentication failed: ${errorMsg}\n\nStatus: ${response.status}\nAPI URL: ${currentApiBaseUrl}\n\nPlease verify:\n1. Your Client ID and Client Secret are correct\n2. You've restarted your development server after adding the credentials\n3. The credentials match your Amadeus account (Production vs Test)\n4. Your Amadeus app has the required APIs enabled`);
    }
    
    throw new Error(`Failed to authenticate: ${errorMsg} (Status: ${response.status})`);
  }

  const tokenData = await response.json();
  accessToken = tokenData.access_token;
  
  // Token expires in tokenData.expires_in seconds (usually 1800 = 30 minutes)
  // Set expiry to 5 minutes before actual expiry for safety
  tokenExpiry = Date.now() + ((tokenData.expires_in - 300) * 1000);

  return accessToken;
}

/**
 * Search for flights
 * @param {string} origin - Origin airport/city code (e.g., 'NYC', 'JFK')
 * @param {string} destination - Destination airport/city code (e.g., 'LAX', 'LON')
 * @param {string} departureDate - Departure date in YYYY-MM-DD format
 * @param {string} returnDate - Optional return date in YYYY-MM-DD format
 * @param {number} adults - Number of adult passengers (default: 1)
 * @param {number} children - Number of children (default: 0)
 * @param {number} infants - Number of infants (default: 0)
 * @param {string} travelClass - Travel class: ECONOMY, PREMIUM_ECONOMY, BUSINESS, FIRST (default: ECONOMY)
 * @param {string} currency - Currency code (default: 'USD')
 * @param {number} max - Maximum number of results (default: 10)
 */
export async function searchFlights({
  origin,
  destination,
  departureDate,
  returnDate = null,
  adults = 1,
  children = 0,
  infants = 0,
  travelClass = 'ECONOMY',
  currency = 'USD',
  max = 10
}) {
  try {
    const token = await getAccessToken();
    
    const apiBaseUrl = getApiBaseUrl();
    let url = `${apiBaseUrl}/v2/shopping/flight-offers?originLocationCode=${origin}&destinationLocationCode=${destination}&departureDate=${departureDate}&adults=${adults}&max=${max}&currencyCode=${currency}`;
    
    if (returnDate) {
      url += `&returnDate=${returnDate}`;
    }
    
    if (children > 0) {
      url += `&children=${children}`;
    }
    
    if (infants > 0) {
      url += `&infants=${infants}`;
    }
    
    url += `&travelClass=${travelClass}`;

    const response = await fetch(url, {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.errors?.[0]?.detail || `Flight search failed: ${response.status}`);
    }

    const data = await response.json();
    return data;
  } catch (error) {
    throw new Error(`Flight search error: ${error.message}`);
  }
}

/**
 * Search for hotels
 * @param {string} cityCode - IATA city code (e.g., 'NYC', 'PAR')
 * @param {string} checkInDate - Check-in date in YYYY-MM-DD format
 * @param {string} checkOutDate - Check-out date in YYYY-MM-DD format
 * @param {number} adults - Number of adults (default: 1)
 * @param {number} roomQuantity - Number of rooms (default: 1)
 * @param {string} currency - Currency code (default: 'USD')
 * @param {number} max - Maximum number of results (default: 10)
 */
export async function searchHotels({
  cityCode,
  checkInDate,
  checkOutDate,
  adults = 1,
  roomQuantity = 1,
  currency = 'USD',
  max = 10
}) {
  try {
    const token = await getAccessToken();
    const apiBaseUrl = getApiBaseUrl();
    
    // Step 1: Search for hotels by city to get hotel IDs
    const listUrl = `${apiBaseUrl}/v1/reference-data/locations/hotels/by-city?cityCode=${cityCode}`;
    
    const listResponse = await fetch(listUrl, {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    });

    if (!listResponse.ok) {
      const errorData = await listResponse.json().catch(() => ({}));
      throw new Error(errorData.errors?.[0]?.detail || `Hotel list search failed: ${listResponse.status}`);
    }

    const listData = await listResponse.json();
    const hotels = listData.data || [];
    
    if (hotels.length === 0) {
      return { data: [] };
    }

    // Store hotel list data for fallback
    const hotelListData = hotels.slice(0, max).map(hotel => ({
      hotel: {
        hotelId: hotel.hotelId,
        name: hotel.name || 'Hotel',
        cityCode: hotel.cityCode || cityCode
      },
      type: 'hotel',
      self: { href: `#${hotel.hotelId}` }
    }));

    // Step 2: Get hotel offers using backend proxy (bypasses CORS)
    try {
      const hotelIds = hotels.slice(0, Math.min(max, 5)).map(hotel => hotel.hotelId);
      
      // Use backend proxy to get hotel offers (no CORS issues)
      const proxyUrl = process.env.REACT_APP_BACKEND_URL || 'http://localhost:3001';
      
      try {
        const proxyResponse = await fetch(`${proxyUrl}/api/hotel-offers`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          hotelIds: hotelIds,
          checkInDate: checkInDate,
          checkOutDate: checkOutDate,
          adults: adults,
          roomQuantity: roomQuantity,
          currency: currency
        })
      });

        if (proxyResponse.ok) {
          const proxyData = await proxyResponse.json();
          if (proxyData.data && proxyData.data.length > 0) {
            return {
              data: proxyData.data.slice(0, max),
              meta: { count: proxyData.data.length }
            };
          }
      } else {
          console.warn('Backend proxy returned error:', proxyResponse.status);
        }
      } catch (proxyError) {
        console.warn('Backend proxy not available, trying direct API call:', proxyError.message);
        
        // Fallback: Try direct API call (will fail due to CORS, but we try anyway)
        // According to Amadeus API guide: hotelIds should be comma-separated (max 5)
        try {
          const hotelIdsString = hotelIds.slice(0, 5).join(',');
          const getUrl = `${apiBaseUrl}/v3/shopping/hotel-offers?hotelIds=${hotelIdsString}&adults=${adults}&checkInDate=${checkInDate}&checkOutDate=${checkOutDate}&currency=${currency}`;
          
          const getResponse = await fetch(getUrl, {
            method: 'GET',
            headers: {
              'Authorization': `Bearer ${token}`,
              'Content-Type': 'application/json'
            }
          });

          if (getResponse.ok) {
            const offersData = await getResponse.json();
            if (offersData.data && offersData.data.length > 0) {
              // Merge offers with hotel list data to ensure we have hotel names
              const mergedOffers = offersData.data.map(offer => {
                // Find matching hotel from list to get name
                const matchingHotel = hotels.find(h => h.hotelId === offer.hotel?.hotelId);
                if (matchingHotel && !offer.hotel?.name) {
                  offer.hotel = {
                    ...offer.hotel,
                    name: matchingHotel.name
                  };
                }
                return offer;
              });
              
        return { 
                data: mergedOffers.slice(0, max),
                meta: { count: mergedOffers.length }
              };
            }
          }
        } catch (err) {
          // CORS will block this, but we tried
          console.warn('Direct API call failed (expected due to CORS):', err.message);
        }
      }

      // If no offers available, return hotel list with basic info
      // Hotel offers endpoint may not be available in test environment
      console.warn('Hotel offers endpoint not available - returning hotel list without pricing');
      return {
        data: hotelListData,
        message: 'Hotel list retrieved (pricing may not be available in test environment)'
      };
    } catch (offersError) {
      // If offers fail completely, return empty
      console.error('Hotel offers error:', offersError);
      return { 
        data: [],
        message: 'Failed to fetch hotel offers. Please check backend server connection.'
      };
    }
  } catch (error) {
    throw new Error(`Hotel search error: ${error.message}`);
  }
}

/**
 * Get city code from city name
 * @param {string} keyword - City name (e.g., 'New York', 'Paris')
 * @param {number} max - Maximum results (default: 5)
 */
export async function getCityCode(keyword, max = 5) {
  try {
    // Validate keyword length (Amadeus API requires 3-50 characters)
    if (!keyword || typeof keyword !== 'string') {
      throw new Error('City name is required');
    }
    
    const trimmedKeyword = keyword.trim();
    if (trimmedKeyword.length < 3) {
      throw new Error(`City name must be at least 3 characters. Received: "${trimmedKeyword}"`);
    }
    
    if (trimmedKeyword.length > 50) {
      throw new Error(`City name must be at most 50 characters. Received: "${trimmedKeyword.substring(0, 50)}..."`);
    }

    const token = await getAccessToken();
    
    const apiBaseUrl = getApiBaseUrl();
    const url = `${apiBaseUrl}/v1/reference-data/locations/cities?keyword=${encodeURIComponent(trimmedKeyword)}&max=${max}`;

    const response = await fetch(url, {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.errors?.[0]?.detail || `City search failed: ${response.status}`);
    }

    const data = await response.json();
    return data.data || [];
  } catch (error) {
    throw new Error(`City code search error: ${error.message}`);
  }
}

/**
 * Get airport code from airport name or city
 * Note: This function searches for airports, but for flight searches we use city codes instead
 * @param {string} keyword - Airport name or city (e.g., 'JFK', 'New York')
 * @param {number} max - Maximum results (default: 5)
 */
export async function getAirportCode(keyword, max = 5) {
  try {
    // Validate keyword length (Amadeus API requires 3-50 characters)
    if (!keyword || typeof keyword !== 'string') {
      throw new Error('Airport name is required');
    }
    
    const trimmedKeyword = keyword.trim();
    if (trimmedKeyword.length < 3) {
      throw new Error(`Airport name must be at least 3 characters. Received: "${trimmedKeyword}"`);
    }
    
    if (trimmedKeyword.length > 50) {
      throw new Error(`Airport name must be at most 50 characters. Received: "${trimmedKeyword.substring(0, 50)}..."`);
    }

    const token = await getAccessToken();
    
    const apiBaseUrl = getApiBaseUrl();
    // Use the airport search endpoint - note that this may not work for all city names
    // For flight searches, it's better to use city codes from getCityCode()
    const url = `${apiBaseUrl}/v1/reference-data/locations?subType=AIRPORT&keyword=${encodeURIComponent(trimmedKeyword)}&max=${max}`;

    const response = await fetch(url, {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      // Don't throw error for airport search - it's optional
      console.warn(`Airport search failed for "${trimmedKeyword}":`, errorData.errors?.[0]?.detail || response.status);
      return [];
    }

    const data = await response.json();
    return data.data || [];
  } catch (error) {
    // Don't throw error - airport codes are optional
    console.warn(`Airport code search error for "${keyword}":`, error.message);
    return [];
  }
}

/**
 * Get airline name from carrier code using Amadeus Reference Data API
 * @param {string} carrierCode - IATA airline code (e.g., 'BA', 'AF', 'LH')
 * @returns {Promise<string|null>} Airline name or null if not found
 */
export async function getAirlineName(carrierCode) {
  try {
    if (!carrierCode || carrierCode.length !== 2) {
      return null;
    }

    const token = await getAccessToken();
    const apiBaseUrl = getApiBaseUrl();
    
    // Use Amadeus Reference Data API to get airline information
    const url = `${apiBaseUrl}/v1/reference-data/airlines?airlineCodes=${carrierCode}`;

    const response = await fetch(url, {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    if (!response.ok) {
      // If API call fails, return null (we'll use fallback mapping)
      return null;
    }

    const data = await response.json();
    if (data.data && data.data.length > 0) {
      return data.data[0].businessName || data.data[0].commonName || null;
    }

    return null;
  } catch (error) {
    // If API fails, we'll use fallback mapping
    console.warn(`Failed to get airline name for ${carrierCode}:`, error.message);
    return null;
  }
}

/**
 * Get airline name from carrier code (with fallback mapping for common airlines)
 * @param {string} carrierCode - IATA airline code (e.g., 'BA', 'AF', 'LH')
 * @returns {string} Airline name or carrier code if not found
 */
export function getAirlineNameFallback(carrierCode) {
  // Common airline mapping (fallback if API doesn't work)
  const airlineMap = {
    'BA': 'British Airways',
    'AF': 'Air France',
    'LH': 'Lufthansa',
    'AA': 'American Airlines',
    'UA': 'United Airlines',
    'DL': 'Delta Air Lines',
    'EK': 'Emirates',
    'QR': 'Qatar Airways',
    'SQ': 'Singapore Airlines',
    'CX': 'Cathay Pacific',
    'QF': 'Qantas',
    'VS': 'Virgin Atlantic',
    'KL': 'KLM',
    'IB': 'Iberia',
    'LX': 'Swiss International Air Lines',
    'OS': 'Austrian Airlines',
    'SN': 'Brussels Airlines',
    'TP': 'TAP Air Portugal',
    'TK': 'Turkish Airlines',
    'EY': 'Etihad Airways',
    'AI': 'Air India',
    'AI': 'Air India',
    '9W': 'Jet Airways',
    '6E': 'IndiGo',
    'SG': 'SpiceJet',
    'AI': 'Air India',
    'AI': 'Air India'
  };

  return airlineMap[carrierCode?.toUpperCase()] || carrierCode || 'Unknown Airline';
}

