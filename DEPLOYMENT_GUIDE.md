# 🚀 Permanent Backend Deployment Guide

This guide will help you deploy your backend server permanently so you don't have to start it manually every time.

## 📋 Prerequisites

- Your backend code is ready
- You have all environment variables ready
- A GitHub account (for easy deployment)

---

## 🎯 Recommended Options (Easiest to Hardest)

### Option 1: **Render.com** (⭐ EASIEST - Recommended)

**Why Render?**
- ✅ Free tier available
- ✅ Automatic deployments from GitHub
- ✅ Easy environment variable setup
- ✅ Auto-restarts on failure
- ✅ HTTPS included

#### Step-by-Step:

1. **Create Account**
   - Go to [render.com](https://render.com)
   - Sign up with GitHub

2. **Create New Web Service**
   - Click "New +" → "Web Service"
   - Connect your GitHub repository
   - Select your repository

3. **Configure Service**
   - **Name:** `travelling-backend` (or any name)
   - **Environment:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm run server`
   - **Plan:** Free (or paid for better performance)

4. **Add Environment Variables**
   Click "Environment" tab and add:
   ```
   NODE_ENV=production
   PORT=3001
   REACT_APP_AMADEUS_API_KEY=your_key_here
   REACT_APP_AMADEUS_CLIENT_SECRET=your_secret_here
   REACT_APP_AMADEUS_API_BASE_URL=https://api.amadeus.com
   SENDGRID_API_KEY=your_sendgrid_key
   SENDGRID_FROM_EMAIL=your_sender_email@domain.com
   ADMIN_EMAIL=ahmed.kaoud2011@gmail.com
   SENDGRID_FROM_NAME=Tourasco Escapes
   ```

5. **Deploy**
   - Click "Create Web Service"
   - Wait for deployment (2-5 minutes)
   - Your backend will be live at: `https://your-app-name.onrender.com`

6. **Update Frontend**
   - Update your frontend `.env` file:
   ```env
   REACT_APP_BACKEND_URL=https://your-app-name.onrender.com
   ```
   - Rebuild and redeploy your frontend

---

### Option 2: **Railway.app** (⭐ Very Easy)

**Why Railway?**
- ✅ Very simple setup
- ✅ Free tier with $5 credit
- ✅ Auto-deploys from GitHub
- ✅ Great developer experience

#### Step-by-Step:

1. **Create Account**
   - Go to [railway.app](https://railway.app)
   - Sign up with GitHub

2. **Create New Project**
   - Click "New Project"
   - Select "Deploy from GitHub repo"
   - Choose your repository

3. **Configure**
   - Railway auto-detects Node.js
   - It will use `railway.json` config file (already created)

4. **Add Environment Variables**
   - Go to "Variables" tab
   - Add all the same variables as Render (see above)

5. **Deploy**
   - Railway auto-deploys
   - Get your URL: `https://your-app-name.up.railway.app`

6. **Update Frontend**
   - Update `.env` with Railway URL
   - Rebuild frontend

---

### Option 3: **Heroku** (Classic Option)

**Why Heroku?**
- ✅ Well-established platform
- ✅ Good documentation
- ⚠️ Free tier discontinued (paid only now)

#### Step-by-Step:

1. **Install Heroku CLI**
   ```bash
   # Download from https://devcenter.heroku.com/articles/heroku-cli
   ```

2. **Login**
   ```bash
   heroku login
   ```

3. **Create App**
   ```bash
   heroku create your-app-name
   ```

4. **Set Environment Variables**
   ```bash
   heroku config:set NODE_ENV=production
   heroku config:set REACT_APP_AMADEUS_API_KEY=your_key
   heroku config:set REACT_APP_AMADEUS_CLIENT_SECRET=your_secret
   heroku config:set REACT_APP_AMADEUS_API_BASE_URL=https://api.amadeus.com
   heroku config:set SENDGRID_API_KEY=your_key
   heroku config:set SENDGRID_FROM_EMAIL=your_email
   heroku config:set ADMIN_EMAIL=ahmed.kaoud2011@gmail.com
   heroku config:set SENDGRID_FROM_NAME="Tourasco Escapes"
   ```

5. **Deploy**
   ```bash
   git push heroku main
   ```

---

### Option 4: **Vercel** (For Serverless)

**Why Vercel?**
- ✅ Great for serverless functions
- ✅ Free tier
- ⚠️ Requires code restructuring for Express apps

**Note:** Vercel is better for serverless functions. For Express apps, Render or Railway are better choices.

---

## 🔧 Environment Variables Checklist

Make sure you have these set in your hosting platform:

### Required:
- ✅ `NODE_ENV=production`
- ✅ `PORT` (usually auto-set, but can be 3001)
- ✅ `REACT_APP_AMADEUS_API_KEY`
- ✅ `REACT_APP_AMADEUS_CLIENT_SECRET`
- ✅ `REACT_APP_AMADEUS_API_BASE_URL=https://api.amadeus.com`
- ✅ `SENDGRID_API_KEY`
- ✅ `SENDGRID_FROM_EMAIL`
- ✅ `ADMIN_EMAIL=ahmed.kaoud2011@gmail.com`
- ✅ `SENDGRID_FROM_NAME=Tourasco Escapes`

---

## 📝 After Deployment

### 1. Test Your Backend
Visit: `https://your-backend-url.com/api/health`

You should see:
```json
{
  "status": "ok",
  "message": "Backend proxy server is running"
}
```

### 2. Update Frontend Configuration

Update your frontend `.env` file:
```env
REACT_APP_BACKEND_URL=https://your-backend-url.com
```

**Important:** Remove the `/api` part - just use the base URL.

### 3. Rebuild and Redeploy Frontend

```bash
npm run build
firebase deploy
```

Or if using another hosting:
```bash
npm run build
# Then deploy to your frontend host
```

---

## 🐛 Troubleshooting

### Backend Not Starting?
- Check environment variables are set correctly
- Check logs in your hosting platform dashboard
- Verify `PORT` is set (some platforms auto-set it)

### Email Not Working?
- Verify `SENDGRID_API_KEY` is correct
- Check `ADMIN_EMAIL` is set to `ahmed.kaoud2011@gmail.com`
- Verify SendGrid sender email is verified in SendGrid dashboard

### CORS Errors?
- Make sure `REACT_APP_BACKEND_URL` in frontend matches your backend URL exactly
- Check backend has `cors()` middleware (already in your code ✅)

### 404 Errors?
- Verify the backend URL doesn't have `/api` in the base URL
- Check that routes are correct: `/api/send-email`, `/api/hotel-offers`

---

## 🎉 Success!

Once deployed, your backend will:
- ✅ Run 24/7 automatically
- ✅ Auto-restart if it crashes
- ✅ Handle email sending permanently
- ✅ No need to start it manually!

---

## 📞 Need Help?

- **Render Support:** [render.com/docs](https://render.com/docs)
- **Railway Support:** [docs.railway.app](https://docs.railway.app)
- **Heroku Support:** [devcenter.heroku.com](https://devcenter.heroku.com)

---

## 🔄 Updating Your Backend

After making changes:
1. Push to GitHub
2. Platform auto-deploys (or manually trigger)
3. Changes go live in 2-5 minutes

**No need to restart manually!** 🎊

