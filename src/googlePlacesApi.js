// Google Places API utility functions for hotel images
// Uses NEW Places API (primary) with fallback to OLD Places API
import config from './config';

const GOOGLE_PLACES_API_KEY = config.googlePlacesApiKey || process.env.REACT_APP_GOOGLE_PLACES_API_KEY || 'AIzaSyCqL1xUWtBeJbGyOs4QsKRBZZ3Aml0xzVA';

/**
 * CORS Proxy Helper (for old API fallback)
 * Tries multiple proxy methods if direct request fails
 */
async function fetchWithProxy(url) {
  const proxies = [
    '', // Try direct first (no proxy)
    'https://api.allorigins.win/raw?url=',
    'https://corsproxy.io/?',
  ];

  for (const proxy of proxies) {
    try {
      const proxyUrl = proxy ? `${proxy}${encodeURIComponent(url)}` : url;
      const response = await fetch(proxyUrl);
      
      if (response.ok) {
        const data = await response.json();
        // Handle string responses from proxies
        return typeof data === 'string' ? JSON.parse(data) : data;
      }
    } catch (error) {
      continue; // Try next proxy
    }
  }
  
  throw new Error('All proxy methods failed');
}

/**
 * Get hotel image using NEW Places API (Primary Method)
 * @param {string} hotelName - Hotel name
 * @param {string} cityName - City name
 * @returns {Promise<string|null>} Image URL or null
 */
async function getHotelImageFromGoogleNew(hotelName, cityName) {
  try {
    if (!hotelName || !cityName) {
      console.warn('Missing hotel name or city name for NEW API');
      return null;
    }

    // NEW Places API: POST /v1/places:searchText
    const searchUrl = 'https://places.googleapis.com/v1/places:searchText';
    const query = `${hotelName} hotel ${cityName}`;
    
    console.log(`NEW API: Searching for "${query}"`);
    
    const searchResponse = await fetch(searchUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': GOOGLE_PLACES_API_KEY,
        'X-Goog-FieldMask': 'places.id,places.displayName,places.photos'
      },
      body: JSON.stringify({
        textQuery: query,
        includedType: 'lodging',
        maxResultCount: 1
      })
    });

    if (searchResponse.ok) {
      const searchData = await searchResponse.json();
      
      if (searchData.places && searchData.places.length > 0) {
        const place = searchData.places[0];
        console.log(`NEW API: Found place: ${place.displayName?.text || 'Unknown'}`);
        
        if (place.photos && place.photos.length > 0) {
          const photo = place.photos[0];
          const photoName = photo.name;
          
          // NEW API photo URL format
          const imageUrl = `https://places.googleapis.com/v1/${photoName}/media?maxWidthPx=600&key=${GOOGLE_PLACES_API_KEY}`;
          console.log(`NEW API: Generated image URL: ${imageUrl}`);
          return imageUrl;
        } else {
          console.warn('NEW API: Place found but no photos available');
        }
      } else {
        console.warn('NEW API: No places found');
      }
    } else {
      const errorData = await searchResponse.json().catch(() => ({}));
      console.warn(`NEW API: Request failed (${searchResponse.status}):`, errorData.error?.message || 'Unknown error');
    }

    return null;
  } catch (error) {
    console.warn('Error with NEW Places API:', error.message);
    return null;
  }
}

/**
 * Get hotel image using OLD Places API (Fallback Method)
 * @param {string} hotelName - Hotel name
 * @param {string} cityName - City name
 * @returns {Promise<string|null>} Image URL or null
 */
async function getHotelImageFromGoogleOld(hotelName, cityName) {
  try {
    if (!hotelName || !cityName) return null;

    // Step 1: Text Search (OLD API)
    const searchQuery = encodeURIComponent(`${hotelName} hotel ${cityName}`);
    const searchUrl = `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${searchQuery}&type=lodging&key=${GOOGLE_PLACES_API_KEY}`;
    
    const searchData = await fetchWithProxy(searchUrl);
    
    if (searchData.status !== 'OK' || !searchData.results || searchData.results.length === 0) {
      return null;
    }

    // Step 2: Get Place Details
    const placeId = searchData.results[0].place_id;
    const detailsUrl = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${placeId}&fields=name,photos&key=${GOOGLE_PLACES_API_KEY}`;
    
    const detailsData = await fetchWithProxy(detailsUrl);
    
    if (detailsData.status !== 'OK' || !detailsData.result || !detailsData.result.photos || detailsData.result.photos.length === 0) {
      return null;
    }

    // Step 3: Get Photo URL
    const photoReference = detailsData.result.photos[0].photo_reference;
    const imageUrl = `https://maps.googleapis.com/maps/api/place/photo?maxwidth=600&photo_reference=${photoReference}&key=${GOOGLE_PLACES_API_KEY}`;
    
    return imageUrl;
  } catch (error) {
    console.warn('Error with OLD Places API:', error.message);
    return null;
  }
}

/**
 * Get hotel image URL from Google Places
 * Tries NEW API first, then falls back to OLD API
 * @param {string} hotelName - Hotel name
 * @param {string} cityName - City name
 * @returns {Promise<string|null>} Image URL or null
 */
export async function getHotelImage(hotelName, cityName) {
  try {
    if (!GOOGLE_PLACES_API_KEY) {
      console.warn('Google Places API key not configured');
      return null;
    }

    console.log(`🔍 Searching for hotel image: "${hotelName}" in "${cityName}"`);

    // Try NEW Places API first (CORS-enabled, modern)
    console.log('Trying NEW Google Places API...');
    const newApiImage = await getHotelImageFromGoogleNew(hotelName, cityName);
    if (newApiImage) {
      console.log('✅ Image found using NEW API:', newApiImage);
      return newApiImage;
    }

    // Fallback to OLD Places API (with CORS proxy)
    console.log('Trying OLD Google Places API as fallback...');
    const oldApiImage = await getHotelImageFromGoogleOld(hotelName, cityName);
    if (oldApiImage) {
      console.log('✅ Image found using OLD API:', oldApiImage);
      return oldApiImage;
    }

    console.warn('❌ No image found for hotel:', hotelName);
    return null;
  } catch (error) {
    console.error('❌ Error getting hotel image:', error.message);
    return null;
  }
}

