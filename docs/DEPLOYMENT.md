# AuraOrbit — Deployment (Option B, free tier)

> **Stack:** Web app on **Firebase Hosting** · API on **Google Cloud Run** · Database on **MongoDB Atlas M0** · Login: Firebase Auth · AI: Gemini.
> All free for personal use. Cloud Run needs a **card on file** (Blaze plan), but there's a budget alert so you're warned long before anything could cost money.
> Decided 2026-12-10. Free tiers change, so re-check the pricing pages if something looks different.

---

## What runs where

| Piece | Where | Address |
|---|---|---|
| Web app (React) | Firebase Hosting | `https://abhisphere-1289.web.app` |
| API (NestJS, the `Dockerfile` in the repo root) | Cloud Run, Mumbai (`asia-south1`) | `https://auraorbit-api-….run.app` |
| Database | MongoDB Atlas M0 (free, 512 MB) | `mongodb+srv://…` (kept secret) |
| Secrets (`MONGO_URI`, `GEMINI_API_KEY`) | Google Secret Manager | never in code or git |

**Why it's safe:**
- The API checks every request's Firebase login token.
- Rate limits are per user (AI routes 30 a minute).
- Security headers are on.
- CORS only allows the web app's address.
- The API logs in to Firebase with Google's **built-in identity**, so no private key is stored anywhere.

---

## Part 0: Install once on your Mac (about 5 min)

1. **Google Cloud CLI**:
   ```bash
   brew install --cask google-cloud-sdk
   ```
   No Homebrew? Use the installer: https://cloud.google.com/sdk/docs/install-sdk
2. Check that it works: `gcloud --version`

---

## Part 1: The database (MongoDB Atlas) (about 10 min)

1. Go to https://www.mongodb.com/cloud/atlas/register and sign up (Google login is fine).
2. **Create a cluster:** pick **M0 (Free)**, provider **AWS**, region **Mumbai (ap-south-1)**, name `auraorbit`, then **Create**.
3. **Database user** (Security → *Database Access* → *Add new database user*):
   - Username `auraorbit`. Click **Autogenerate secure password**, then **copy it into a password manager**.
   - Role: *Read and write to any database*.
4. **Network access** (Security → *Network Access* → *Add IP address*): choose **Allow access from anywhere** (`0.0.0.0/0`).
   *Why:* Cloud Run's IP addresses change, and the free tier can't use private networking. The database is still protected by the strong password and an encrypted connection.
5. **Get the connection string** (*Connect* → *Drivers*). It looks like this:
   ```
   mongodb+srv://auraorbit:<password>@auraorbit.xxxxx.mongodb.net/?retryWrites=true&w=majority
   ```
   Put your password in place of `<password>`, and add the database name **`abhisphere`** right after `.net/`:
   ```
   mongodb+srv://auraorbit:YOUR_PASSWORD@auraorbit.xxxxx.mongodb.net/abhisphere?retryWrites=true&w=majority
   ```
6. **Copy your current data into Atlas.** Docker must be running:
   ```bash
   ./scripts/copy-db-to-atlas.sh "mongodb+srv://auraorbit:YOUR_PASSWORD@auraorbit.xxxxx.mongodb.net/abhisphere?retryWrites=true&w=majority"
   ```

---

## Part 2: The API (Google Cloud Run) (about 15 min)

1. **Upgrade the Firebase project to Blaze** (needed for Cloud Run):
   - Firebase console → project **abhisphere-1289** → bottom-left *Upgrade* → **Blaze**, then add your card.
2. **Budget alert:**
   - https://console.cloud.google.com/billing → *Budgets & alerts* → *Create budget*.
   - Amount **₹100**, with alerts at **50% / 90% / 100%**.
   - You'll get an email long before anything costs money (personal use should stay at ₹0).
3. **Log in and pick the project** (in Terminal):
   ```bash
   gcloud auth login
   gcloud config set project abhisphere-1289
   ```
4. **Turn on the services** (run once):
   ```bash
   gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com
   ```
5. **Store the two secrets** (paste your values between the quotes):
   ```bash
   printf '%s' 'mongodb+srv://auraorbit:YOUR_PASSWORD@…/abhisphere?retryWrites=true&w=majority' | gcloud secrets create mongo-uri --data-file=-
   printf '%s' 'YOUR_GEMINI_API_KEY' | gcloud secrets create gemini-api-key --data-file=-
   ```
   Let the API read them:
   ```bash
   SA="$(gcloud projects describe abhisphere-1289 --format='value(projectNumber)')-compute@developer.gserviceaccount.com"
   for s in mongo-uri gemini-api-key; do
     gcloud secrets add-iam-policy-binding $s --member="serviceAccount:$SA" --role=roles/secretmanager.secretAccessor
   done
   ```
6. **Deploy the API** (from the repo root):
   ```bash
   ./scripts/deploy-api.sh
   ```
   - The first time, it asks to create an *Artifact Registry* repository. Answer **Y**.
   - It takes about 3–5 minutes, then prints the API address, for example `https://auraorbit-api-abc123-el.a.run.app`. **Copy it.**
7. **Check it:** open `<API address>/health` in a browser. You should see `{"ok":true…}`.
8. **Keep storage free:**
   - https://console.cloud.google.com/artifacts → the `cloud-run-source-deploy` repository → *Cleanup policies*.
   - Add **"Keep most recent versions: 2"**, so old builds don't pile up past the free 0.5 GB.

---

## Part 3: The web app (Firebase Hosting) (about 5 min)

1. Create `apps/web/.env.production` (it's git-ignored) with the API address from Part 2:
   ```
   VITE_API_URL=https://auraorbit-api-abc123-el.a.run.app
   ```
2. Log in to Firebase (once):
   ```bash
   npx firebase-tools@14 login
   ```
3. **Deploy:**
   ```bash
   ./scripts/deploy-web.sh
   ```
4. Open **https://abhisphere-1289.web.app** and log in with your email + password.

`web.app` and `firebaseapp.com` are already allowed for Firebase login, so there's nothing to add.

---

## Part 4: On your phone 📲

1. Open **https://abhisphere-1289.web.app** in Chrome on the Pixel. It now works on mobile data too.
2. Chrome menu **⋮** → **Install app** (or *Add to Home screen*).
3. Open **Aura** from the home screen. It runs full screen, with its own icon.

---

## Updating later

- API changed? → `./scripts/deploy-api.sh`
- Web app changed? → `./scripts/deploy-web.sh`
- (Later: GitHub Actions can run both automatically on every push to `main`.)

## Good to know

- **The first request after idle** takes about 1–3 s (Cloud Run starts a container). After that it's instant.
- **Logs:** Cloud Run → `auraorbit-api` → *Logs*. Only note **ids** are logged, never note text.
- **Local development is unchanged:** `pnpm dev` still uses the local Docker database and `.env`.
- **Never commit** `.env`, `.env.production` or connection strings. If a secret leaks, change it at the source (Atlas password / Gemini key), then run `gcloud secrets versions add …` and redeploy.
