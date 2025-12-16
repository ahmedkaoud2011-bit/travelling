// Configuration file to load environment variables
// This ensures env vars are available even if .env file isn't being read properly

const config = {
  openaiApiKey: process.env.REACT_APP_OPENAI_API_KEY || '',
  amadeusApiKey: process.env.REACT_APP_AMADEUS_API_KEY || '',
  amadeusClientSecret: process.env.REACT_APP_AMADEUS_CLIENT_SECRET || '',
  googlePlacesApiKey: process.env.REACT_APP_GOOGLE_PLACES_API_KEY || '',
  backendUrl: process.env.REACT_APP_BACKEND_URL || 'http://localhost:3001'
};

// Fallback: Try to load from window._env if set (for build-time injection)
if (typeof window !== 'undefined' && window._env) {
  config.openaiApiKey = window._env.REACT_APP_OPENAI_API_KEY || config.openaiApiKey;
  config.amadeusApiKey = window._env.REACT_APP_AMADEUS_API_KEY || config.amadeusApiKey;
  config.amadeusClientSecret = window._env.REACT_APP_AMADEUS_CLIENT_SECRET || config.amadeusClientSecret;
  config.googlePlacesApiKey = window._env.REACT_APP_GOOGLE_PLACES_API_KEY || config.googlePlacesApiKey;
}

export default config;

