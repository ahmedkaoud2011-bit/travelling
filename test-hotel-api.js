// Test script to check Amadeus Hotel API
require('dotenv').config();

const AMADEUS_API_KEY = process.env.REACT_APP_AMADEUS_API_KEY;
const AMADEUS_CLIENT_SECRET = process.env.REACT_APP_AMADEUS_CLIENT_SECRET;
// Using PRODUCTION API (not test)
const API_BASE_URL = process.env.REACT_APP_AMADEUS_API_BASE_URL || 'https://api.amadeus.com';

console.log('🔍 Testing Amadeus Hotel API...\n');
console.log('API Base URL:', API_BASE_URL);
console.log('API Key:', AMADEUS_API_KEY ? `${AMADEUS_API_KEY.substring(0, 10)}...` : 'MISSING');
console.log('Client Secret:', AMADEUS_CLIENT_SECRET ? `${AMADEUS_CLIENT_SECRET.substring(0, 10)}...` : 'MISSING\n');

if (!AMADEUS_API_KEY || !AMADEUS_CLIENT_SECRET) {
  console.error('❌ Missing Amadeus API credentials in .env file!');
  process.exit(1);
}

async function getAccessToken() {
  try {
    const response = await fetch(`${API_BASE_URL}/v1/security/oauth2/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: AMADEUS_API_KEY,
        client_secret: AMADEUS_CLIENT_SECRET
      })
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(`Auth failed: ${JSON.stringify(error)}`);
    }

    const data = await response.json();
    return data.access_token;
  } catch (error) {
    console.error('❌ Error getting access token:', error.message);
    throw error;
  }
}

async function searchHotelsByCity(cityCode) {
  try {
    const token = await getAccessToken();
    console.log('✅ Got access token\n');

    // Step 1: Get hotels by city
    console.log(`📍 Step 1: Searching hotels in city: ${cityCode}`);
    const listUrl = `${API_BASE_URL}/v1/reference-data/locations/hotels/by-city?cityCode=${cityCode}`;
    
    const listResponse = await fetch(listUrl, {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    });

    if (!listResponse.ok) {
      const error = await listResponse.json();
      throw new Error(`Hotel list failed: ${JSON.stringify(error)}`);
    }

    const listData = await listResponse.json();
    const hotels = listData.data || [];
    
    console.log(`✅ Found ${hotels.length} hotels\n`);
    
    if (hotels.length === 0) {
      console.log('❌ No hotels found for this city');
      return;
    }

    // Show first 3 hotels
    console.log('📋 First 3 hotels:');
    hotels.slice(0, 3).forEach((hotel, index) => {
      console.log(`\n${index + 1}. Hotel ID: ${hotel.hotelId}`);
      console.log(`   Name: ${hotel.name || 'N/A'}`);
      console.log(`   City Code: ${hotel.cityCode || 'N/A'}`);
    });

    // Step 2: Try to get hotel offers for first hotel
    if (hotels.length > 0) {
      const firstHotel = hotels[0];
      console.log(`\n💰 Step 2: Getting offers for hotel: ${firstHotel.hotelId} (${firstHotel.name})`);
      
      const checkInDate = '2025-12-21';
      const checkOutDate = '2025-12-24';
      
      // Use correct v3 endpoint: GET /v3/shopping/hotel-offers
      console.log(`\n   Using correct v3 endpoint...`);
      const searchUrl = `${API_BASE_URL}/v3/shopping/hotel-offers?hotelIds=${firstHotel.hotelId}&adults=2&checkInDate=${checkInDate}&checkOutDate=${checkOutDate}&roomQuantity=1&currency=USD`;
      
      console.log(`   Method: GET`);
      console.log(`   Endpoint: /v3/shopping/hotel-offers`);
      console.log(`   URL: ${searchUrl}\n`);
      
      const offersResponse = await fetch(searchUrl, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      console.log(`   Response Status: ${offersResponse.status} ${offersResponse.statusText}`);

      if (offersResponse.ok) {
        const offersData = await offersResponse.json();
        console.log(`\n✅ Hotel Offers Response:`);
        console.log(JSON.stringify(offersData, null, 2));
        
        if (offersData.data && offersData.data.length > 0) {
          const offer = offersData.data[0];
          console.log(`\n📊 Offer Details:`);
          console.log(`   Hotel: ${offer.hotel?.name || 'N/A'}`);
          if (offer.offers && offer.offers.length > 0) {
            const price = offer.offers[0].price;
            console.log(`   Price: ${price?.currency || 'USD'} ${price?.total || 'N/A'}`);
            console.log(`   Base: ${price?.base || 'N/A'}`);
          }
        } else {
          console.log('\n⚠️  No offers found in response');
        }
      } else {
        const error = await offersResponse.json();
        console.log(`\n❌ Hotel Offers Error:`);
        console.log(JSON.stringify(error, null, 2));
      }
    }

  } catch (error) {
    console.error('\n❌ Error:', error.message);
    console.error(error.stack);
  }
}

// Test with Sydney (SYD) - common test city
console.log('Testing with Sydney (SYD)...\n');
searchHotelsByCity('SYD').catch(console.error);

