# AbhiSphere — Deployment (Free Tier Plan)

> Goal: run the full MVP for **₹0 / $0 per month**. Checked November 2026 — free tiers change, so re-verify on each provider's pricing page before signing up.

## 1. The free stack

| Piece | Service | Free tier (approx.) | Notes |
|---|---|---|---|
| Frontend | **Vercel** (or Cloudflare Pages) | Generous hobby tier | Static Vite build, auto-deploy from GitHub, preview URLs per branch |
| API | **Render** free web service | 750 instance-hours/month | **Sleeps after 15 min idle**, ~30–60 s cold start. 750 h covers one service 24/7. |
| Database | **MongoDB Atlas M0** | 512 MB, shared cluster | Plenty for one person's tasks/notes/expenses |
| Auth | **Firebase Auth** (Spark plan) | Free for email/Google/Microsoft at our scale | |
| File storage | **Firebase Storage on Blaze** *(see §2)* | 5 GB no-cost quota | Needs a card on file; set a ₹/$ 1 budget alert |
| AI | **Google Gemini API** free tier | Low per-minute/per-day limits on Flash models | Enough for personal use; OpenAI as paid fallback |
| Cron jobs | **GitHub Actions** scheduled workflow | Free for public repos, 2,000 min/month for private | Calls `/internal/cron/*` |
| CI | GitHub Actions | same | lint, typecheck, tests |
| Errors | Sentry (Developer plan) | free | optional |
| Uptime | UptimeRobot / cron-job.org | free | pinging also reduces cold starts |
| Email (Phase 2) | Resend | ~3k emails/month | |

## 2. Gotchas found while checking

1. **Railway is no longer free.** It's a short trial with credits, then ~$5/month Hobby. The repo history mentions Railway — we switch the API to **Render**.
2. **Firebase Storage now requires the Blaze (pay-as-you-go) plan**, even to use its no-cost quota (after Feb 2026 Spark projects lost bucket access). Options:
   - **A (chosen):** Upgrade the Firebase project to Blaze, set a budget alert at $1. Usage stays inside the free 5 GB → $0 bill. Requires adding a card.
   - **B (no card):** Store encrypted files in **MongoDB GridFS** (shares the 512 MB Atlas limit — fine for a few dozen PDFs) or Cloudinary free.
   - Our `StorageService` interface means we can switch later without touching vault code.
3. **Render sleeps.** First request after idle takes up to a minute. Mitigations: a friendly "waking server…" UI state, and an uptime ping every 10–14 min (stays within 750 h).
4. **Gemini free-tier quotas are small and change often.** The AI service must handle 429 errors gracefully and show "AI busy, try again".
5. **CORS & auth domains:** add the Vercel domain to the API's `CORS_ORIGIN` and to Firebase Auth → *Authorized domains*. Microsoft SSO needs the Firebase redirect URI registered in Azure (Entra ID) app registration (free).

## 3. Environment variables

### API (`apps/api/.env`)
```
PORT=8080
MONGO_URI=
CORS_ORIGIN=http://localhost:5173,https://<app>.vercel.app
FIREBASE_ADMIN_PROJECT_ID=
FIREBASE_ADMIN_CLIENT_EMAIL=
FIREBASE_ADMIN_PRIVATE_KEY=
FIREBASE_STORAGE_BUCKET=
VAULT_MASTER_KEY=          # 32 bytes base64 — generate once, never commit, back it up
AI_PROVIDER=gemini
GEMINI_API_KEY=
OPENAI_API_KEY=            # optional
CRON_SECRET=
```

### Web (`apps/web/.env`)
```
VITE_API_URL=
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
```

> ⚠️ Losing `VAULT_MASTER_KEY` = all vault data unreadable. Store a copy in a password manager.

## 4. Deploy order
1. Atlas cluster + DB user + network access
2. Firebase project: enable Email, Google, Microsoft providers; service account for Admin SDK
3. Render: API from `apps/api` (build `pnpm --filter api build`, start `node dist/main`)
4. Vercel: web from `apps/web` (build `pnpm --filter web build`, output `dist`)
5. Wire env vars + CORS + authorized domains
6. GitHub Actions: CI workflow + cron workflow
7. Smoke test: sign up → create task → log in as second user → confirm isolation
