# Backend Proxy Server Setup

This backend proxy server bypasses CORS restrictions to fetch **exact hotel prices** from Amadeus API.

## Setup Instructions

### 1. Install Dependencies

```bash
npm install
```

### 2. Environment Variables

Create a `.env` file in the root directory with your Amadeus API credentials:

```env
REACT_APP_AMADEUS_API_KEY=your_amadeus_client_id
REACT_APP_AMADEUS_CLIENT_SECRET=your_amadeus_client_secret
REACT_APP_AMADEUS_API_BASE_URL=https://api.amadeus.com
PORT=3001
```

**Note:** The backend server uses the same environment variables as your React app.

### 3. Run the Application

#### Option A: Run Both Servers Together (Recommended)
```bash
npm run dev
```
This starts both the backend proxy (port 3001) and React frontend (port 3000) simultaneously.

#### Option B: Run Servers Separately

**Terminal 1 - Backend Server:**
```bash
npm run server
```

**Terminal 2 - React Frontend:**
```bash
npm start
```

### 4. Verify Backend is Running

Check if the backend is running by visiting:
```
http://localhost:3001/api/health
```

You should see:
```json
{
  "status": "ok",
  "message": "Backend proxy server is running"
}
```

## How It Works

1. **Frontend** (React) makes requests to `/api/hotel-offers` on `localhost:3001`
2. **Backend** (Express) receives the request and calls Amadeus API from the server
3. **No CORS issues** because server-to-server requests don't have CORS restrictions
4. **Backend** returns exact hotel prices to the frontend

## Production Deployment

For production, you'll need to:

1. Deploy the backend server (Express) to a hosting service like:
   - Heroku
   - Railway
   - Render
   - AWS
   - DigitalOcean

2. Update the frontend `.env` file with your production backend URL:
   ```env
   REACT_APP_BACKEND_URL=https://your-backend-domain.com
   ```

3. Deploy your React app to:
   - Vercel
   - Netlify
   - AWS S3 + CloudFront
   - Any static hosting service

## Troubleshooting

### Backend not connecting?
- Make sure port 3001 is not in use
- Check that `.env` file has correct Amadeus credentials
- Verify backend is running: `http://localhost:3001/api/health`

### Still seeing CORS errors?
- Ensure backend server is running before starting React app
- Check that `REACT_APP_BACKEND_URL` is set correctly (defaults to `http://localhost:3001`)

### No hotel prices showing?
- Check backend server logs for errors
- Verify Amadeus API credentials are correct
- Ensure backend server is accessible from frontend

