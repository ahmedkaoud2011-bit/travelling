# ⚡ Quick Deployment Guide

## 🎯 Fastest Way: Render.com (5 minutes)

### Step 1: Push to GitHub
```bash
git add .
git commit -m "Ready for deployment"
git push origin main
```

### Step 2: Deploy on Render
1. Go to [render.com](https://render.com) → Sign up
2. Click "New +" → "Web Service"
3. Connect GitHub → Select your repo
4. Configure:
   - **Name:** `travelling-backend`
   - **Start Command:** `npm run server`
5. Add Environment Variables (click "Environment"):
   ```
   NODE_ENV=production
   REACT_APP_AMADEUS_API_KEY=your_key
   REACT_APP_AMADEUS_CLIENT_SECRET=your_secret
   REACT_APP_AMADEUS_API_BASE_URL=https://api.amadeus.com
   SENDGRID_API_KEY=your_key
   SENDGRID_FROM_EMAIL=your_email
   ADMIN_EMAIL=ahmed.kaoud2011@gmail.com
   SENDGRID_FROM_NAME=Tourasco Escapes
   ```
6. Click "Create Web Service"
7. Wait 2-5 minutes → Done! ✅

### Step 3: Update Frontend
Update `.env` in your frontend:
```env
REACT_APP_BACKEND_URL=https://your-app-name.onrender.com
```

Then rebuild:
```bash
npm run build
firebase deploy
```

**That's it! Your backend runs 24/7 now! 🎉**

---

## 🔄 Alternative: Railway (Even Easier)

1. Go to [railway.app](https://railway.app) → Sign up
2. "New Project" → "Deploy from GitHub"
3. Select repo → Auto-deploys!
4. Add environment variables in "Variables" tab
5. Done! ✅

---

## 📋 Environment Variables Needed

Copy these to your hosting platform:

```
NODE_ENV=production
REACT_APP_AMADEUS_API_KEY=your_key
REACT_APP_AMADEUS_CLIENT_SECRET=your_secret
REACT_APP_AMADEUS_API_BASE_URL=https://api.amadeus.com
SENDGRID_API_KEY=your_sendgrid_key
SENDGRID_FROM_EMAIL=your_sender@email.com
ADMIN_EMAIL=ahmed.kaoud2011@gmail.com
SENDGRID_FROM_NAME=Tourasco Escapes
```

---

## ✅ Test After Deployment

Visit: `https://your-backend-url.com/api/health`

Should show:
```json
{"status":"ok","message":"Backend proxy server is running"}
```

---

**Need help?** See `DEPLOYMENT_GUIDE.md` for detailed instructions.

