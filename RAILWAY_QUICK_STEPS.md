# 🚂 Railway Deployment - Quick Steps

## ⚡ Fast Track (5-10 minutes)

### 1️⃣ Push to GitHub
```bash
git add .
git commit -m "Ready for Railway"
git push origin main
```

### 2️⃣ Create Railway Account
- Go to [railway.app](https://railway.app)
- Click "Start a New Project"
- Login with GitHub

### 3️⃣ Deploy
- Click "New Project"
- Select "Deploy from GitHub repo"
- Choose your repository
- Railway auto-detects and starts deploying

### 4️⃣ Add Environment Variables
Go to your service → "Variables" tab → Add these:

```
NODE_ENV=production
PORT=3001
REACT_APP_AMADEUS_API_KEY=your_key
REACT_APP_AMADEUS_CLIENT_SECRET=your_secret
REACT_APP_AMADEUS_API_BASE_URL=https://api.amadeus.com
SENDGRID_API_KEY=your_key
SENDGRID_FROM_EMAIL=your_email
ADMIN_EMAIL=ahmed.kaoud2011@gmail.com
SENDGRID_FROM_NAME=Tourasco Escapes
```

### 5️⃣ Get Your URL
- Service → Settings → Domains
- Copy the URL (e.g., `https://xxx.up.railway.app`)

### 6️⃣ Test
Visit: `https://your-url.up.railway.app/api/health`
Should show: `{"status":"ok",...}`

### 7️⃣ Update Frontend
Edit `.env`:
```env
REACT_APP_BACKEND_URL=https://your-url.up.railway.app
```

Then:
```bash
npm run build
firebase deploy
```

## ✅ Done! Backend runs 24/7 now!

---

**For detailed steps, see `RAILWAY_DEPLOYMENT.md`**

