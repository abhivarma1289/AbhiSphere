# AbhiSphere — Setup, Accounts & How It Runs

> Your checklist of everything the app needs, when it needs it, and how the pieces work together.

---

## Part A — Needed NOW (to run locally)

### A1. Software on your Mac

| Tool | Status | What it's for |
|---|---|---|
| Node.js 22 | ✅ installed | Runs the API and the Vite dev server |
| Git | ✅ installed | Version control |
| VS Code | ✅ installed | Editor + "Run Task" |
| Docker Desktop | ✅ installed | Runs MongoDB locally in a container |
| pnpm | ❌ **install it** | The project's package manager (monorepo) |

```bash
npm install -g pnpm@10      # one time
```

### A2. Firebase project (free Spark plan) — https://console.firebase.google.com

You probably already have a project (login worked before). Check each item:

- [ ] **Project exists** — note the *Project ID*.
- [ ] **Authentication → Sign-in method:** *Email/Password* = Enabled, *Google* = Enabled.
  (*Microsoft* comes in step 0.5 — not now.)
- [ ] **Authentication → Settings → Authorized domains:** `localhost` is listed (it is by default).
- [ ] **Web app config → `apps/web/.env`**
  Project settings (⚙️) → General → *Your apps* → Web app (create one with `</>` if none) → *SDK setup and configuration* → **Config**. Copy into:
  ```
  VITE_FIREBASE_API_KEY=...
  VITE_FIREBASE_AUTH_DOMAIN=<project-id>.firebaseapp.com
  VITE_FIREBASE_PROJECT_ID=<project-id>
  VITE_FIREBASE_STORAGE_BUCKET=...
  VITE_FIREBASE_MESSAGING_SENDER_ID=...
  VITE_FIREBASE_APP_ID=...
  ```
- [ ] **Service account key → `apps/api/.env`**
  Project settings → *Service accounts* → **Generate new private key** → downloads a JSON file. Copy three values:
  ```
  FIREBASE_ADMIN_PROJECT_ID=<project_id from JSON>
  FIREBASE_ADMIN_CLIENT_EMAIL=<client_email from JSON>
  FIREBASE_ADMIN_PRIVATE_KEY="<private_key from JSON, exactly as-is, in double quotes>"
  ```
  ⚠️ This key = full admin access to your Firebase project. **Never commit it, never paste it in chat.** Delete the downloaded JSON after copying (or keep it in a password manager). If it leaks: Service accounts → Manage keys in Google Cloud → delete the key → generate a new one.

> The web config and the service account **must come from the same Firebase project**, otherwise every API call returns 401.

### A3. Database — nothing to do
Local MongoDB runs in Docker (`docker-compose.yml`). `apps/api/.env` already has
`MONGO_URI=mongodb://localhost:27017/abhisphere?directConnection=true`. No account needed until deploy.

### A4. GitHub — already done
Repo `abhivarma1289/AbhiSphere` exists. Used later for CI and deploys.

---

## Part B — Needed LATER (don't do yet)

| When (roadmap step) | Account / key | Where | Free? |
|---|---|---|---|
| 0.5 Login options | **Microsoft (Azure) account** → Entra ID *App registration* (client ID + secret) | portal.azure.com | ✅ free |
| 0.9 First deploy | **MongoDB Atlas** — M0 cluster, DB user, connection string | cloud.mongodb.com | ✅ free (512 MB) |
| 0.9 First deploy | **Render** — hosts the API | render.com (sign in with GitHub) | ✅ free (sleeps when idle) |
| 0.9 First deploy | **Vercel** — hosts the web app | vercel.com (sign in with GitHub) | ✅ free |
| 1.5 AI service | **Gemini API key** | aistudio.google.com → Get API key | ✅ free tier |
| 1.7 Vault | `VAULT_MASTER_KEY` — generate: `openssl rand -base64 32` | your terminal → password manager | ✅ |
| 1.7 Vault docs | **Firebase Blaze plan** + card + $1 budget alert (or use GridFS, no card) | Firebase console → Upgrade | ✅ within free quota |
| 1.8 Reminders | `CRON_SECRET` — generate: `openssl rand -hex 32` | terminal | ✅ |
| 1.11 Polish | Sentry, UptimeRobot (optional) | sentry.io, uptimerobot.com | ✅ |

We'll do each one together when we reach that step.

---

## Part C — Running the app every day

### Before you start
1. **Open Docker Desktop** (wait for the whale icon to stop animating).
2. **Open the project folder in VS Code** (`AbhiSphere/`, the repo root — tasks.json lives there).

### Start
- Press **Cmd+Shift+B** → runs **Dev: All** → three things start in order:
  1. `Dev: Mongo` — starts the MongoDB container (no-op if already running)
  2. `Dev: API` — NestJS on http://localhost:8080 (auto-restarts on save)
  3. `Dev: Web` — Vite on http://localhost:5173 (browser auto-refreshes on save)
- Or: Cmd+Shift+P → *Tasks: Run Task* → pick one task.

### Use
| URL | What |
|---|---|
| http://localhost:5173 | The app (log in, create tasks) |
| http://localhost:8080/health | API alive check → `{"ok":true}` |
| http://localhost:8080/docs | Swagger — try API endpoints by hand |

### Stop
- Click the 🗑️ (Kill Terminal) on the API and Web terminal tabs.
- Optional: *Run Task → Stop: Mongo* (data is kept). Or just quit Docker Desktop.

### Tests
*Run Task → Test: API*.

---

## Part D — How it all works

### The local picture

```
┌──────────────────────── your Mac ────────────────────────────┐
│                                                               │
│  Browser ── http://localhost:5173 ──► Vite dev server         │
│    │         (serves React code, hot reload)   [Dev: Web]     │
│    │                                                          │
│    │ ① login (email / Google)                                 │
│    ├─────────────────────────────────────────► Firebase Auth ─┼──► (Google cloud)
│    │ ② gets ID token (JWT, valid 1h)          ◄───────────────┤
│    │                                                          │
│    │ ③ fetch /tasks  + "Authorization: Bearer <token>"        │
│    ▼                                                          │
│  NestJS API  http://localhost:8080             [Dev: API]     │
│    │ ④ verify token with Firebase Admin SDK (service account) │
│    │ ⑤ query Mongo with userId = token's uid                  │
│    ▼                                                          │
│  MongoDB in Docker  localhost:27017            [Dev: Mongo]   │
│    data stored in Docker volume "mongo-data"                  │
└───────────────────────────────────────────────────────────────┘
```

### Each piece, in plain words

- **Vite (Web, port 5173)** — a dev server. It takes your React/TypeScript files, compiles them on the fly, and sends them to the browser. When you save a file, the page updates instantly (Hot Module Replacement). It reads `apps/web/.env` and exposes only variables starting with `VITE_` to the browser code.

- **Firebase Auth (cloud)** — handles passwords and Google login so we never store passwords ourselves. After login it gives the browser an **ID token**: a signed JWT that says "this is user `uid` X, email Y", valid for 1 hour and auto-refreshed.

- **Two kinds of Firebase keys — why?**
  - *Web config* (`VITE_FIREBASE_*`): **public**. It just says "which Firebase project". It ends up in the browser anyway.
  - *Service account* (`FIREBASE_ADMIN_*`): **secret**. Lets the API act as admin of your project. Only lives on the server.

- **NestJS API (port 8080)** — our backend. `nest start --watch` recompiles TypeScript and restarts when you save. For every request it:
  1. checks CORS (is this request from an allowed site, i.e. localhost:5173?)
  2. verifies the token (who is this?) — 401 if missing/invalid
  3. validates the body with DTOs (step 0.1) — 400 if bad
  4. runs the service, which **always** filters by `userId`
  It reads `apps/api/.env` via `@nestjs/config`.

- **MongoDB in Docker (port 27017)** — the database. Docker runs it in an isolated **container** from the `mongodb/mongodb-atlas-local` **image** (MongoDB + Atlas Vector Search, so `$vectorSearch` works locally), so you don't install Mongo on your Mac. Data is stored in Docker **volumes** (`atlas-data`, `atlas-config`), so it survives restarts. `docker compose down -v` would delete it.

- **`.env` files** — config + secrets per machine. Ignored by git. The `.env.example` files are the committed templates listing what's needed.

- **VS Code tasks** — `.vscode/tasks.json` just runs the same terminal commands for you (`docker compose up -d mongo`, `npm run start:dev`, `npm run dev`). "Background" tasks + problem matchers let VS Code know when a server is ready.

### Walkthrough: "Create task" click
1. You type a title → React calls `createTask()` in `features/tasks/api.ts`.
2. It asks Firebase for the current ID token and sends `POST http://localhost:8080/tasks` with the token.
3. Browser first sends a CORS *preflight* (`OPTIONS`); API says "localhost:5173 is allowed".
4. API verifies the token → knows your `uid`.
5. `ValidationPipe` checks the body against `CreateTaskDto`.
6. `TasksService.create(uid, dto)` → Mongo inserts `{ userId: uid, title, ... }`.
7. API returns the task JSON → React shows it.

---

## Part E — Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Blank page, console: `auth/invalid-api-key` | `apps/web/.env` empty/wrong | Fill Firebase web config, restart **Dev: Web** (Vite reads .env only at start) |
| Logged in, but tasks fail with **401** | Service account missing or from a different project | Fill `FIREBASE_ADMIN_*` from the same project, restart API |
| API log: `MongooseServerSelectionError` / ECONNREFUSED 27017 | Mongo not running | Start Docker Desktop → *Run Task → Dev: Mongo* |
| `docker: Cannot connect to the Docker daemon` | Docker Desktop closed | Open Docker Desktop |
| `EADDRINUSE :8080` or `:5173` | Old server still running | Kill old terminal, or `lsof -ti tcp:8080 \| xargs kill` |
| Browser: **CORS error** | Origin not in `CORS_ORIGIN` | Add it in `apps/api/.env`, restart API |
| Google popup closes with `auth/unauthorized-domain` | Domain not authorized | Firebase → Auth → Settings → Authorized domains |
| `FIREBASE_ADMIN_PRIVATE_KEY` parse error | Quotes / `\n` broken | Keep the whole key in double quotes, exactly as in the JSON |
