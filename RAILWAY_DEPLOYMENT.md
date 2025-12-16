# 🚂 Railway.app Deployment Guide - Step by Step

This guide will walk you through deploying your backend to Railway.app permanently.

---

## 📋 Prerequisites

1. ✅ Your code is ready
2. ✅ GitHub account (free)
3. ✅ Code pushed to GitHub repository
4. ✅ All environment variables ready

---

## 🚀 Step-by-Step Deployment

### Step 1: Push Your Code to GitHub

If you haven't already, push your code to GitHub:

```bash
# Check if you have a git repository
git status

# If not initialized, initialize it:
git init
git add .
git commit -m "Ready for Railway deployment"

# If you don't have a GitHub repo yet:
# 1. Go to github.com and create a new repository
# 2. Then connect it:
git remote add origin https://github.com/yourusername/your-repo-name.git
git branch -M main
git push -u origin main
```

**Or** if you already have a GitHub repo:
```bash
git add .
git commit -m "Add Railway deployment config"
git push origin main
```

---

### Step 2: Create Railway Account

1. Go to **[railway.app](https://railway.app)**
2. Click **"Start a New Project"** or **"Login"**
3. Sign up with **GitHub** (recommended - easiest way)
   - Click "Login with GitHub"
   - Authorize Railway to access your GitHub

---

### Step 3: Create New Project

1. After logging in, you'll see the Railway dashboard
2. Click **"New Project"** button (top right)
3. Select **"Deploy from GitHub repo"**
4. You'll see a list of your GitHub repositories
5. **Select your travelling repository**
6. Railway will automatically detect it's a Node.js project

---

### Step 4: Configure the Service

Railway will automatically:
- ✅ Detect Node.js
- ✅ Use `railway.json` config (already created)
- ✅ Set up the service

**You may need to verify:**
- **Start Command:** Should be `node server.js` or `npm run server`
- Railway usually auto-detects this correctly

---

### Step 5: Add Environment Variables

This is **CRITICAL** - Your backend won't work without these!

1. In your Railway project, click on your service
2. Go to the **"Variables"** tab
3. Click **"New Variable"** and add each one:

#### Required Environment Variables:

Add these one by one:

```
NODE_ENV
Value: production
```

```
PORT
Value: 3001
```

```
REACT_APP_AMADEUS_API_KEY
Value: [Your Amadeus API Key from .env file]
```

```
REACT_APP_AMADEUS_CLIENT_SECRET
Value: [Your Amadeus Client Secret from .env file]
```

```
REACT_APP_AMADEUS_API_BASE_URL
Value: https://api.amadeus.com
```

```
SENDGRID_API_KEY
Value: [Your SendGrid API Key from .env file]
```

```
SENDGRID_FROM_EMAIL
Value: [Your sender email - must be verified in SendGrid]
```

```
ADMIN_EMAIL
Value: ahmed.kaoud2011@gmail.com
```

```
SENDGRID_FROM_NAME
Value: Tourasco Escapes
```

**Tip:** You can also add them all at once by clicking "Raw Editor" and pasting:
```
NODE_ENV=production
PORT=3001
REACT_APP_AMADEUS_API_KEY=your_key_here
REACT_APP_AMADEUS_CLIENT_SECRET=your_secret_here
REACT_APP_AMADEUS_API_BASE_URL=https://api.amadeus.com
SENDGRID_API_KEY=your_sendgrid_key
SENDGRID_FROM_EMAIL=your_sender@email.com
ADMIN_EMAIL=ahmed.kaoud2011@gmail.com
SENDGRID_FROM_NAME=Tourasco Escapes
```

---

### Step 6: Deploy

1. Railway will **automatically start deploying** when you:
   - First connect the repo
   - Push new code to GitHub
   - Or click "Redeploy" in the dashboard

2. Watch the **"Deployments"** tab to see progress
3. Wait 2-5 minutes for deployment to complete
4. You'll see a green checkmark ✅ when done

---

### Step 7: Get Your Backend URL

1. After deployment, Railway will show you a URL
2. Click on your service → **"Settings"** tab
3. Under **"Domains"**, you'll see your URL:
   - Example: `https://travelling-backend-production.up.railway.app`
4. **Copy this URL** - you'll need it for the frontend!

**Or** Railway may auto-generate a domain. Check the **"Networking"** tab.

---

### Step 8: Test Your Backend

1. Open your browser
2. Visit: `https://your-railway-url.up.railway.app/api/health`
3. You should see:
   ```json
   {
     "status": "ok",
     "message": "Backend proxy server is running"
   }
   ```

✅ **If you see this, your backend is live and working!**

---

### Step 9: Update Frontend Configuration

Now update your frontend to use the Railway backend:

1. Open your `.env` file in the frontend
2. Update or add:
   ```env
   REACT_APP_BACKEND_URL=https://your-railway-url.up.railway.app
   ```
   **Important:** Use the full URL without `/api` at the end

3. Save the file

4. Rebuild your frontend:
   ```bash
   npm run build
   ```

5. Redeploy your frontend (Firebase or wherever it's hosted):
   ```bash
   firebase deploy
   ```

---

## 🎉 Success! Your Backend is Now Permanent!

Your backend will now:
- ✅ Run 24/7 automatically
- ✅ Auto-restart if it crashes
- ✅ Auto-deploy when you push to GitHub
- ✅ Handle all email sending
- ✅ No manual server starts needed!

---

## 🔄 Updating Your Backend

Whenever you make changes:

1. Make your code changes
2. Push to GitHub:
   ```bash
   git add .
   git commit -m "Your update message"
   git push origin main
   ```
3. Railway **automatically detects** the push
4. Railway **automatically redeploys** (2-5 minutes)
5. Changes go live automatically!

**No manual deployment needed!** 🎊

---

## 🐛 Troubleshooting

### Backend Not Starting?

1. **Check Logs:**
   - Go to Railway dashboard
   - Click on your service
   - Click **"Deployments"** tab
   - Click on the latest deployment
   - Check **"Logs"** for errors

2. **Common Issues:**
   - Missing environment variables → Add them in "Variables" tab
   - Wrong start command → Check "Settings" → "Start Command" should be `node server.js`
   - Port issues → Railway auto-sets PORT, but you can set it to 3001

### Email Not Working?

1. Verify `SENDGRID_API_KEY` is correct in Railway variables
2. Check `ADMIN_EMAIL` is set to `ahmed.kaoud2011@gmail.com`
3. Verify sender email is verified in SendGrid dashboard
4. Check Railway logs for email errors

### CORS Errors?

1. Make sure `REACT_APP_BACKEND_URL` in frontend matches Railway URL exactly
2. Check that Railway URL doesn't have `/api` at the end
3. Verify backend has `cors()` middleware (already in your code ✅)

### 404 Errors?

1. Check Railway URL is correct
2. Test: `https://your-url.up.railway.app/api/health`
3. Make sure routes start with `/api/`

### Deployment Failing?

1. Check Railway logs for specific errors
2. Verify `package.json` has all dependencies
3. Make sure `server.js` file exists in root directory
4. Check that Node.js version is compatible (Railway auto-detects)

---

## 💰 Railway Pricing

- **Free Tier:** $5 credit/month (usually enough for small projects)
- **Hobby Plan:** $5/month (if you need more)
- **Pro Plan:** $20/month (for production apps)

**For your use case, free tier should be enough!**

---

## 📞 Need Help?

- **Railway Docs:** [docs.railway.app](https://docs.railway.app)
- **Railway Discord:** [discord.gg/railway](https://discord.gg/railway)
- **Check Logs:** Always check Railway logs first - they show exactly what's wrong

---

## ✅ Checklist

Before considering deployment complete:

- [ ] Code pushed to GitHub
- [ ] Railway account created
- [ ] Project created and connected to GitHub
- [ ] All environment variables added
- [ ] Deployment successful (green checkmark)
- [ ] Backend URL obtained
- [ ] Health check works (`/api/health`)
- [ ] Frontend `.env` updated with Railway URL
- [ ] Frontend rebuilt and redeployed
- [ ] Tested email sending from frontend

---

**You're all set! Your backend is now permanent! 🚂✨**

