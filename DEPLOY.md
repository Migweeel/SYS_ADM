# Free Deployment Guide (PostgreSQL + Free Hosting)

This app persists **all data** (users, sessions, Kanban tasks, pull requests, Docker builds, QA runs, releases, and notifications) in **PostgreSQL** and automatically creates tables and seeds starter data on first boot.

You can deploy it **100% free with no credit card** using **Neon** (free PostgreSQL) + either **Vercel** (recommended — fast, no sleep) or **Render** (traditional Node server).

---

## Step 1: Create a Free PostgreSQL Database (Neon)

1. Go to [neon.tech](https://neon.tech) and sign up (free, no credit card required).
2. Click **New Project**, name it `sysops-team-hub`, and click **Create Project**.
3. Copy your **Connection String** (it looks like `postgresql://neondb_owner:...@ep-xxx.aws.neon.tech/neondb?sslmode=require`).

*(Alternative: [supabase.com](https://supabase.com) also offers a free PostgreSQL database — copy its Pooler/Transaction or Session connection string as `DATABASE_URL`.)*

---

## Step 2: Push Code to GitHub

Push the contents of this folder (`package.json`, `server.ts`, `db.ts`, `api/`, `src/`, `vercel.json`, `render.yaml`, etc.) to a GitHub repository.

> **Important:** Make sure `package.json` is at the root of your GitHub repo (or set the **Root Directory** to `sysadm-main` in Vercel/Render if you push the outer zip folder).

---

## Step 3A: Deploy Free on Vercel (Recommended — Always Fast, No Sleep)

1. Go to [vercel.com](https://vercel.com) and sign in with GitHub.
2. Click **Add New → Project** and import your repository.
3. Vercel automatically detects `vercel.json` (`buildCommand: npm run build`, `outputDirectory: dist`, and `/api/*` → `api/index.ts`).
4. Under **Environment Variables**, add:
   - `DATABASE_URL` = *(paste your Neon connection string)*
   - *(Optional)* `MANAGER_USERNAME` = `manager`
   - *(Optional)* `MANAGER_PASSWORD` = *(change from default before sharing publicly)*
5. Click **Deploy**.
6. Once live, open `https://<your-app>.vercel.app/api/health` — you should see:
   ```json
   { "status": "ok", "database": "connected", "timestamp": "..." }
   ```

---

## Step 3B: Deploy Free on Render (Alternative — Persistent Node Server)

1. Go to [render.com](https://render.com) and sign in with GitHub.
2. Click **New + → Blueprint** (or **New + → Web Service**):
   - If using **Blueprint**, select your repo — Render reads `render.yaml` automatically.
   - If using **Web Service**, set:
     - **Build Command:** `npm install && npm run build`
     - **Start Command:** `npm start`
     - **Instance Type:** `Free`
     - **Health Check Path:** `/api/health`
3. Add the environment variable:
   - `DATABASE_URL` = *(paste your Neon connection string)*
   - `NODE_ENV` = `production`
4. Click **Deploy**.

> Note: Render's free web service sleeps after 15 minutes of inactivity (~30–50s wake-up), but **all your data stays permanently saved in Neon PostgreSQL**.

---

## Running Locally

1. Install [Node.js 20+](https://nodejs.org/).
2. Copy `.env.example` to `.env` and set `DATABASE_URL` (either your Neon URL or a local PostgreSQL URL).
3. Run:
   ```bash
   npm install
   npm run dev
   ```
4. Open `http://localhost:3000`.
