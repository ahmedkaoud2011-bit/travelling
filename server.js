// Backend proxy server for Amadeus API (bypasses CORS)
const express = require('express');
const cors = require('cors');
const sgMail = require('@sendgrid/mail');
require('dotenv').config();

// Initialize SendGrid
if (process.env.SENDGRID_API_KEY) {
  sgMail.setApiKey(process.env.SENDGRID_API_KEY);
  console.log('✅ SendGrid API key loaded');
} else {
  console.warn('⚠️ SendGrid API key not found in environment variables');
}

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json());

// Store for access token
let accessToken = null;
let tokenExpiry = null;

/**
 * Get Amadeus OAuth access token
 */
async function getAccessToken() {
  // Check if we have a valid token
  if (accessToken && tokenExpiry && Date.now() < tokenExpiry) {
    return accessToken;
  }

  const clientId = process.env.REACT_APP_AMADEUS_API_KEY;
  const clientSecret = process.env.REACT_APP_AMADEUS_CLIENT_SECRET;
  const apiBaseUrl = process.env.REACT_APP_AMADEUS_API_BASE_URL || 'https://api.amadeus.com';

  if (!clientId || !clientSecret) {
    throw new Error('Amadeus API credentials not configured');
  }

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
    throw new Error(errorData.error_description || `Authentication failed: ${response.status}`);
  }

  const tokenData = await response.json();
  accessToken = tokenData.access_token;
  tokenExpiry = Date.now() + ((tokenData.expires_in - 300) * 1000); // 5 min buffer

  return accessToken;
}

/**
 * Proxy endpoint for hotel offers
 */
app.post('/api/hotel-offers', async (req, res) => {
  try {
    const { hotelIds, checkInDate, checkOutDate, adults, roomQuantity, currency } = req.body;

    if (!hotelIds || !Array.isArray(hotelIds) || hotelIds.length === 0) {
      return res.status(400).json({ error: 'hotelIds array is required' });
    }

    if (!checkInDate || !checkOutDate) {
      return res.status(400).json({ error: 'checkInDate and checkOutDate are required' });
    }

    const token = await getAccessToken();
    const apiBaseUrl = process.env.REACT_APP_AMADEUS_API_BASE_URL || 'https://api.amadeus.com';

    // Fetch offers for hotels using v3 endpoint
    // According to Amadeus API guide: hotelIds should be comma-separated (max 5 hotels per request)
    try {
      // Join hotel IDs with comma (max 5 hotels per request as per API docs)
      const hotelIdsString = hotelIds.slice(0, 5).join(',');
      
      // Correct endpoint: GET /v3/shopping/hotel-offers
      // Parameters: hotelIds (comma-separated), adults, checkInDate, checkOutDate, currency
      const url = `${apiBaseUrl}/v3/shopping/hotel-offers?hotelIds=${hotelIdsString}&adults=${adults || 1}&checkInDate=${checkInDate}&checkOutDate=${checkOutDate}&currency=${currency || 'USD'}`;
      
      console.log(`Fetching hotel offers for hotels: ${hotelIdsString}`);
      console.log(`URL: ${url}`);
      
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      if (response.ok) {
        const data = await response.json();
        console.log(`✅ Successfully got offers for ${data.data?.length || 0} hotels`);
        
        // Return all offers (data.data is an array of hotel offers)
        const validOffers = (data.data || []).filter(offer => offer !== null && offer !== undefined);
        
        res.json({
          data: validOffers,
          meta: { count: validOffers.length }
        });
        return;
      } else {
        // Log the error for debugging
        const errorData = await response.json().catch(() => ({}));
        console.warn(`❌ Hotel offers API returned ${response.status}:`, errorData.errors?.[0]?.detail || errorData.errors?.[0]?.title || 'Unknown error');
        res.json({
          data: [],
          meta: { count: 0 }
        });
        return;
      }
    } catch (error) {
      console.warn(`Error fetching hotel offers:`, error.message);
      res.json({
        data: [],
        meta: { count: 0 }
      });
      return;
    }

    res.json({
      data: validOffers,
      meta: { count: validOffers.length }
    });
  } catch (error) {
    console.error('Hotel offers proxy error:', error);
    res.status(500).json({ error: error.message || 'Failed to fetch hotel offers' });
  }
});

/**
 * Send email via SendGrid
 */
app.post('/api/send-email', async (req, res) => {
  try {
    console.log('📧 Email request received');
    const { to, subject, html, text, bookingData } = req.body;
    
    // Log what booking data was received
    if (bookingData) {
      console.log('📧 Booking data received in backend:', {
        hasFlight: !!bookingData.flight,
        hasHotel: !!bookingData.hotel,
        hasItinerary: !!bookingData.itinerary,
        flightType: typeof bookingData.flight,
        hotelType: typeof bookingData.hotel,
        flightKeys: bookingData.flight ? Object.keys(bookingData.flight) : 'N/A',
        hotelKeys: bookingData.hotel ? Object.keys(bookingData.hotel) : 'N/A',
        itineraryLength: bookingData.itinerary ? bookingData.itinerary.length : 0
      });
      
      // Log flight structure
      if (bookingData.flight) {
        console.log('📧 Flight data structure:', {
          hasFullFlightData: !!bookingData.flight.fullFlightData,
          hasItineraries: !!(bookingData.flight.fullFlightData?.itineraries || bookingData.flight.itineraries),
          directItineraries: !!bookingData.flight.itineraries,
          fullDataItineraries: !!bookingData.flight.fullFlightData?.itineraries
        });
      }
      
      // Log hotel structure
      if (bookingData.hotel) {
        console.log('📧 Hotel data structure:', {
          hasFullHotelData: !!bookingData.hotel.fullHotelData,
          hasName: !!bookingData.hotel.name,
          hasImageUrl: !!bookingData.hotel.imageUrl,
          hotelName: bookingData.hotel.name || bookingData.hotel.fullHotelData?.hotel?.name || 'N/A'
        });
      }
    }

    if (!to || !subject) {
      console.error('❌ Missing required fields: to or subject');
      return res.status(400).json({ error: 'to and subject are required' });
    }

    if (!process.env.SENDGRID_API_KEY) {
      console.warn('⚠️ SendGrid API key not configured. Email not sent.');
      return res.status(500).json({ error: 'Email service not configured' });
    }

    // Get sender email from env or use default
    const fromEmail = process.env.SENDGRID_FROM_EMAIL || 'noreply@yourdomain.com';
    const adminEmail = process.env.ADMIN_EMAIL || fromEmail; // Email to notify admin
    
    console.log('📧 Email details:', {
      to,
      from: fromEmail,
      subject,
      hasHtml: !!html,
      adminEmail
    });

    const msg = {
      to,
      from: {
        email: fromEmail,
        name: process.env.SENDGRID_FROM_NAME || 'Tourasco Escapes'
      },
      subject,
      text: text || html.replace(/<[^>]*>/g, ''), // Strip HTML for text version
      html: html || text
    };

    const emailResult = await sgMail.send(msg);
    console.log(`✅ Email sent successfully to ${to}`);
    console.log('📧 SendGrid response:', emailResult[0]?.statusCode, emailResult[0]?.headers);

    // If booking data is provided, also send notification to admin
    if (bookingData && adminEmail && adminEmail !== fromEmail) {
      console.log('📧 Preparing admin email with booking data:', {
        hasFlight: !!bookingData.flight,
        hasHotel: !!bookingData.hotel,
        hasItinerary: !!bookingData.itinerary,
        hasTransferFees: !!bookingData.transferFees,
        flightKeys: bookingData.flight ? Object.keys(bookingData.flight) : [],
        hotelKeys: bookingData.hotel ? Object.keys(bookingData.hotel) : []
      });
      
      const adminSubject = `New Booking Request - ${bookingData.customerName}`;
      
      // Helper function to format date
      const formatDate = (dateString) => {
        if (!dateString) return 'N/A';
        try {
          const date = new Date(dateString);
          return date.toLocaleDateString('en-US', { 
            weekday: 'short', 
            year: 'numeric', 
            month: 'short', 
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
          });
        } catch {
          return dateString;
        }
      };
      
      // Helper function to get airline name from carrier code
      const getAirlineName = (carrierCode, airlineReferences = {}) => {
        // First check if airline references are provided in flight data
        if (airlineReferences && airlineReferences[carrierCode]) {
          return airlineReferences[carrierCode];
        }
        
        // Fallback mapping for common airlines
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
          '9W': 'Jet Airways',
          '6E': 'IndiGo',
          'SG': 'SpiceJet'
        };
        
        return airlineMap[carrierCode?.toUpperCase()] || carrierCode || 'Unknown Airline';
      };
      
      // Build flight details section
      let flightDetailsHtml = '';
      if (bookingData.flight) {
        console.log('📧 Building flight details, flight object:', JSON.stringify(bookingData.flight).substring(0, 200));
        // Check if fullFlightData exists, otherwise use the flight object directly
        const flight = bookingData.flight.fullFlightData || bookingData.flight;
        const itineraries = flight.itineraries || [];
        console.log('📧 Flight itineraries found:', itineraries.length, 'itineraries');
        let allFlightsHtml = '';
        
        // Get airline references from flight data if available
        const airlineReferences = flight.references?.airlines || flight.dictionaries?.carriers || {};
        
        itineraries.forEach((itinerary, idx) => {
          const flightType = idx === 0 ? 'Outbound' : 'Return';
          const segments = itinerary.segments || [];
          
          segments.forEach((segment, segIdx) => {
            const carrierCode = segment.carrierCode || 'N/A';
            const airlineName = getAirlineName(carrierCode, airlineReferences);
            allFlightsHtml += `
              <div style="margin-bottom: 15px; padding: 10px; background-color: #ffffff; border-left: 3px solid #6366f1;">
                <p style="margin: 0 0 5px 0;"><strong>${flightType} Flight ${segments.length > 1 ? `Segment ${segIdx + 1}` : ''}:</strong></p>
                <p style="margin: 3px 0; padding-left: 15px;">
                  <strong>Airline:</strong> ${airlineName} (${carrierCode} ${segment.number || ''})<br>
                  <strong>Departure:</strong> ${formatDate(segment.departure?.at)} from ${segment.departure?.iataCode || 'N/A'} ${segment.departure?.terminal ? `Terminal ${segment.departure.terminal}` : ''}<br>
                  <strong>Arrival:</strong> ${formatDate(segment.arrival?.at)} to ${segment.arrival?.iataCode || 'N/A'} ${segment.arrival?.terminal ? `Terminal ${segment.arrival.terminal}` : ''}<br>
                  ${segment.duration ? `<strong>Duration:</strong> ${segment.duration.replace('PT', '').replace('H', 'h ').replace('M', 'm')}</strong><br>` : ''}
                </p>
              </div>
            `;
          });
        });
        
        flightDetailsHtml = `
          <h4 style="color: #6366f1; margin-top: 20px;">✈️ Flight Details</h4>
          <div style="background-color: #f9f9f9; padding: 15px; border-radius: 8px; margin: 10px 0;">
            ${allFlightsHtml}
            <div style="margin-top: 15px; padding-top: 15px; border-top: 1px solid #ddd;">
              <p style="margin: 5px 0;"><strong>Total Flight Price:</strong> ${bookingData.flight.currency || bookingData.currency} ${bookingData.flight.price ? parseFloat(bookingData.flight.price).toFixed(2) : 'N/A'}</p>
              ${flight.travelerPricings ? `<p style="margin: 5px 0;"><strong>Travelers:</strong> ${flight.travelerPricings.length} passenger(s)</p>` : ''}
            </div>
          </div>
        `;
      }
      
      // Build hotel details section
      let hotelDetailsHtml = '';
      if (bookingData.hotel) {
        console.log('📧 Building hotel details, hotel data:', {
          hasFullHotelData: !!bookingData.hotel.fullHotelData,
          hasName: !!bookingData.hotel.name,
          hasImageUrl: !!bookingData.hotel.imageUrl
        });
        
        // Check if fullHotelData exists, otherwise use the hotel object directly
        const hotel = bookingData.hotel.fullHotelData || bookingData.hotel;
        const hotelName = bookingData.hotel.name || hotel.hotel?.name || 'N/A';
        const hotelAddress = hotel.hotel?.address || hotel.address || {};
        const addressLines = hotelAddress.lines || [];
        const addressStr = addressLines.length > 0 ? addressLines.join(', ') : 
                          (hotelAddress.cityName ? `${hotelAddress.cityName}, ${hotelAddress.countryCode || ''}` : 'N/A');
        const postalCode = hotelAddress.postalCode || '';
        const fullAddress = addressStr + (postalCode ? ` ${postalCode}` : '');
        
        hotelDetailsHtml = `
          <h4 style="color: #6366f1; margin-top: 20px;">🏨 Hotel Details</h4>
          <div style="background-color: #f9f9f9; padding: 15px; border-radius: 8px; margin: 10px 0;">
            ${bookingData.hotel.imageUrl ? `
              <div style="margin-bottom: 15px;">
                <img src="${bookingData.hotel.imageUrl}" alt="${hotelName}" style="max-width: 100%; border-radius: 8px; height: auto; box-shadow: 0 2px 8px rgba(0,0,0,0.1);" />
              </div>
            ` : ''}
            <p style="margin: 8px 0;"><strong>Hotel Name:</strong> ${hotelName}</p>
            ${bookingData.hotel.hotelId ? `<p style="margin: 8px 0;"><strong>Hotel ID:</strong> ${bookingData.hotel.hotelId}</p>` : ''}
            ${fullAddress !== 'N/A' ? `<p style="margin: 8px 0;"><strong>Address:</strong> ${fullAddress}</p>` : ''}
            ${hotel.hotel?.rating ? `<p style="margin: 8px 0;"><strong>Rating:</strong> ${hotel.hotel.rating} ⭐</p>` : ''}
            <p style="margin: 8px 0;"><strong>Check-in Date:</strong> ${formatDate(bookingData.hotel.checkInDate)}</p>
            <p style="margin: 8px 0;"><strong>Check-out Date:</strong> ${formatDate(bookingData.hotel.checkOutDate)}</p>
            <p style="margin: 8px 0;"><strong>Duration:</strong> ${bookingData.nights} night(s)</p>
            <div style="margin-top: 15px; padding-top: 15px; border-top: 1px solid #ddd;">
              <p style="margin: 5px 0;"><strong>Total Hotel Price:</strong> ${bookingData.hotel.currency || bookingData.currency} ${bookingData.hotel.price ? parseFloat(bookingData.hotel.price).toFixed(2) : 'N/A'}</p>
            </div>
          </div>
        `;
      }
      
      // Build transfer fees section
      let transferDetailsHtml = '';
      if (bookingData.transferFees && bookingData.transferFees.total > 0) {
        transferDetailsHtml = `
          <h4 style="color: #6366f1; margin-top: 20px;">🚗 Transfer Fees</h4>
          <div style="background-color: #f9f9f9; padding: 15px; border-radius: 8px; margin: 10px 0;">
            <p style="margin: 5px 0;"><strong>Total Transfer Fees:</strong> ${bookingData.currency} ${parseFloat(bookingData.transferFees.total).toFixed(2)}</p>
          </div>
        `;
      }
      
      // Build itinerary section
      let itineraryHtml = '';
      if (bookingData.itinerary) {
        console.log('📧 Building itinerary, length:', bookingData.itinerary.length);
        let formattedItinerary = bookingData.itinerary
          .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
          .replace(/\*(.*?)\*/g, '<em>$1</em>')
          .replace(/^### (.*$)/gim, '<h5 style="color: #6366f1; margin-top: 15px; margin-bottom: 8px;">$1</h5>')
          .replace(/^## (.*$)/gim, '<h4 style="color: #6366f1; margin-top: 20px; margin-bottom: 10px;">$1</h4>')
          .replace(/^# (.*$)/gim, '<h3 style="color: #6366f1; margin-top: 25px; margin-bottom: 12px;">$1</h3>')
          .replace(/\n\n/g, '</p><p style="margin: 8px 0;">')
          .replace(/\n/g, '<br>');
        formattedItinerary = '<p style="margin: 8px 0;">' + formattedItinerary + '</p>';
        
        itineraryHtml = `
          <h4 style="color: #6366f1; margin-top: 20px;">📅 Complete Day-by-Day Itinerary</h4>
          <div style="background-color: #f9f9f9; padding: 20px; border-radius: 8px; margin: 10px 0; line-height: 1.6; color: #333;">
            ${formattedItinerary}
          </div>
        `;
      }
      
      const adminHtml = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #6366f1;">📧 New Booking Request Received</h2>
          
          <h3 style="color: #333; margin-top: 25px; border-bottom: 2px solid #6366f1; padding-bottom: 10px;">👤 Customer Details</h3>
          <div style="background-color: #f5f5f5; padding: 15px; border-radius: 8px; margin: 10px 0;">
            <p style="margin: 5px 0;"><strong>Name:</strong> ${bookingData.customerName}</p>
            <p style="margin: 5px 0;"><strong>Email:</strong> ${bookingData.customerEmail}</p>
            <p style="margin: 5px 0;"><strong>Phone:</strong> ${bookingData.customerPhone}</p>
          </div>
          
          <h3 style="color: #333; margin-top: 25px; border-bottom: 2px solid #6366f1; padding-bottom: 10px;">📋 Package Summary</h3>
          <div style="background-color: #f5f5f5; padding: 15px; border-radius: 8px; margin: 10px 0;">
            <p style="margin: 5px 0;"><strong>Package Type:</strong> ${bookingData.packageType}</p>
            <p style="margin: 5px 0;"><strong>Total Price:</strong> ${bookingData.currency} ${parseFloat(bookingData.totalPrice).toFixed(2)}</p>
            <p style="margin: 5px 0;"><strong>Duration:</strong> ${bookingData.nights} nights</p>
            <p style="margin: 5px 0;"><strong>Destination:</strong> ${bookingData.destination || 'N/A'}</p>
            <p style="margin: 5px 0;"><strong>Departure City:</strong> ${bookingData.departureCity || 'N/A'}</p>
            <p style="margin: 5px 0;"><strong>Adults:</strong> ${bookingData.adults || 1}</p>
            ${bookingData.children > 0 ? `<p style="margin: 5px 0;"><strong>Children:</strong> ${bookingData.children}</p>` : ''}
          </div>
          
          ${flightDetailsHtml || '<div style="background-color: #fff3cd; padding: 15px; border-radius: 8px; margin: 10px 0; border-left: 3px solid #ffc107;"><p style="margin: 0; color: #856404;">⚠️ Flight details not available</p></div>'}
          ${hotelDetailsHtml || '<div style="background-color: #fff3cd; padding: 15px; border-radius: 8px; margin: 10px 0; border-left: 3px solid #ffc107;"><p style="margin: 0; color: #856404;">⚠️ Hotel details not available</p></div>'}
          ${transferDetailsHtml || ''}
          ${itineraryHtml || '<div style="background-color: #fff3cd; padding: 15px; border-radius: 8px; margin: 10px 0; border-left: 3px solid #ffc107;"><p style="margin: 0; color: #856404;">⚠️ Itinerary not available</p></div>'}
          
          <div style="background-color: #e8f4f8; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #6366f1;">
            <p style="margin: 0; font-size: 16px; font-weight: bold; color: #333;">
              ⚠️ Please contact the customer within 24 hours to confirm and book this package.
            </p>
          </div>
        </div>
      `;

      const adminMsg = {
        to: adminEmail,
        from: {
          email: fromEmail,
          name: process.env.SENDGRID_FROM_NAME || 'Tourasco Escapes'
        },
        subject: adminSubject,
        html: adminHtml
      };

      try {
        await sgMail.send(adminMsg);
        console.log(`✅ Admin notification sent to ${adminEmail}`);
      } catch (adminError) {
        console.error('⚠️ Failed to send admin notification:', adminError.message);
        // Don't fail the main request if admin email fails
      }
    }

    res.json({ success: true, message: 'Email sent successfully' });
  } catch (error) {
    console.error('❌ SendGrid error:', error);
    res.status(500).json({ 
      error: 'Failed to send email', 
      details: error.response?.body?.errors || error.message 
    });
  }
});

/**
 * Health check endpoint
 */
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Backend proxy server is running' });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Backend proxy server running on port ${PORT}`);
  console.log(`📡 Ready to proxy Amadeus API requests`);
  console.log(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
  if (process.env.NODE_ENV === 'production') {
    console.log(`✅ Production mode - Server will run permanently`);
  }
});

