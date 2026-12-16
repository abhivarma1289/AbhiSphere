# AbhiSphere — Architecture

> **How** the app is built. Scope lives in [SCOPE.md](SCOPE.md).

---

## 1. Big picture

```
 Browser (React + MUI, PWA)
   │  1. login with Firebase (email / Google / Microsoft)
   │  2. gets a Firebase ID token (JWT, ~1h, auto-refreshed)
   │  3. calls API with  Authorization: Bearer <token>
   ▼
 NestJS API ──verify token──► Firebase Admin SDK
   │  4. global AuthGuard → req.user = { uid, email }
   │  5. every query filtered by userId = uid
   ├──► MongoDB Atlas (all structured data)
   ├──► File storage (encrypted vault documents)
   └──► AI provider (Gemini / OpenAI) via AiService
```

**Firebase does identity** ("who are you?"). **Our API does authorization** ("what can you touch?") and owns all data.

## 2. Repo layout

```
AbhiSphere/
├─ apps/
│  ├─ api/                 NestJS
│  │  └─ src/
│  │     ├─ common/        guards, decorators, base schema, crypto, filters
│  │     ├─ auth/          AuthGuard, @Public, @CurrentUser, Firebase admin
│  │     ├─ users/         profile, settings, app-lock PIN
│  │     ├─ tags/
│  │     ├─ tasks/  expenses/  notes/  meetings/
│  │     ├─ vault/         credentials, documents, links
│  │     ├─ reminders/
│  │     ├─ ai/            AiService + providers
│  │     ├─ search/  trash/  export/
│  │     └─ main.ts
│  └─ web/                 React + Vite
│     └─ src/
│        ├─ app/           router, providers, layout
│        ├─ lib/           apiClient, firebase, queryClient
│        ├─ features/<module>/   api.ts · hooks.ts · types.ts · components/ · pages/
│        └─ components/    shared UI (EmptyState, ConfirmDialog, TagPicker…)
├─ packages/shared/        shared TS types & enums
└─ docs/
```

Each backend module = `module.ts` + `controller.ts` + `service.ts` + `schemas/` + `dto/`.
Each frontend feature = same folder shape. Learn one, you know them all.

## 3. Auth design

### Frontend
- One `auth` service (`lib/auth.ts`): `loginEmail`, `signupEmail`, `loginGoogle`, `loginMicrosoft`, `resetPassword`, `logout`.
- One `AuthProvider` + `useAuth()` hook → `{ user, loading }`. Routes wait for `loading === false` (no flicker).
- One `apiClient` that attaches `await user.getIdToken()` (Firebase refreshes it automatically — no forced refresh per call) and retries once on 401 with a forced refresh.

### Backend
- **Global `AuthGuard`** (registered as `APP_GUARD`) verifies the Firebase token on every route.
- `@Public()` decorator opts a route out (e.g. `/health`).
- `@CurrentUser()` param decorator gives a typed `{ uid, email }` — no `req: any`.
- First authenticated call upserts a `users` document (profile bootstrap).
- **Global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`** — unknown fields (like `userId`) are rejected.

### Ownership rule (enforced in every service)
```ts
// ✅ always
model.findOne({ _id: id, userId: user.uid, deletedAt: null })
// ❌ never
model.findById(id)
```
`userId` is **only** ever set from the token, never from the request body.

## 4. Data conventions (all collections)

| Field | Purpose |
|---|---|
| `userId: string` | Firebase uid — owner. Indexed. |
| `createdAt`, `updatedAt` | Mongoose `timestamps: true` |
| `deletedAt: Date \| null` | Soft delete. Trash = `deletedAt != null`. TTL/cron purges after 30 days. |
| `tagIds: ObjectId[]` | References `tags` (where tags apply) |

Every list query includes `{ userId, deletedAt: null }`. Compound indexes start with `userId`.

### Main collections

| Collection | Key fields |
|---|---|
| `users` | uid, email, displayName, photoURL, providers, timezone, currency, theme, appLock { pinHash, scope, autoLockMinutes }, vaultKeyEnc |
| `tags` | userId, name, color |
| `tasks` | title, description, dueDate, priority, status, category, archived, completedAt |
| `expenses` | date, amount (stored in **minor units**, e.g. paise), currency, type, category, note |
| `notes` | title, body (markdown), template |
| `meetings` | title, startAt, endAt, attendees[], location, link, notes, aiSummary { keyPoints[], actionItems[] } |
| `vault_credentials` | name, url, username, **secretEnc**, notesEnc |
| `vault_documents` | name, type, expiresAt, fileRef, **fileKeyEnc**, size, mime |
| `vault_links` | groupName, title, url |
| `reminders` | kind (task/meeting/vault/standalone/alarm), refId, fireAt, repeat, status |
| `audit_logs` | userId, action (vault.view, vault.copy…), at |

## 5. API conventions

- REST, JSON, plural nouns: `GET /tasks`, `POST /tasks`, `PATCH /tasks/:id`, `DELETE /tasks/:id` (soft), `POST /tasks/:id/restore`.
- Pagination: `?page=&limit=` → `{ items, page, limit, total }`.
- Errors: Nest exceptions → `{ statusCode, message }`.
- Swagger at `/docs` (dev only in production).
- Dates in UTC in DB; converted with the user's timezone at the edges.

## 6. Vault security (D10, D11)

**Envelope encryption, server side:**
1. `VAULT_MASTER_KEY` (32 random bytes) lives only in the API's env vars.
2. Each user gets a random **data key**; it's stored encrypted with the master key (`users.vaultKeyEnc`).
3. Secrets/files are encrypted with the user's data key using **AES-256-GCM** (Node `crypto`) — gives confidentiality + tamper detection.
4. Vault files are encrypted **before** upload; storage only ever sees ciphertext.

**Why not client-side (PIN-derived) encryption for MVP?** A 4–6 digit PIN is trivially brute-forced if used as a key, a forgotten PIN = permanently lost data, and it's much more complex. Server-side envelope encryption protects against a DB leak (the attacker needs the DB **and** the env key). A zero-knowledge "master password" mode is a Phase 2 upgrade.

**App Lock:** PIN hashed with bcrypt/argon2 in `users.appLock.pinHash`; unlock returns a short-lived "vault unlocked" token the frontend sends with vault requests; auto-lock timer on the frontend; failed-attempt throttling. Biometric = WebAuthn passkey (optional, end of MVP).

**Never:** log secrets, return secrets in list endpoints (only on explicit "reveal"), send vault data to AI.

## 7. AI design

```
AiController ─► AiService ─┬─► ChatProvider (interface)        chosen by AI_CHAT_PROVIDER
                           │     ├─ GeminiChatProvider   (default, free)
                           │     ├─ ClaudeChatProvider   (later — agents)
                           │     └─ OpenAI / Ollama      (optional)
                           └─► EmbeddingProvider (interface)    chosen by AI_EMBED_PROVIDER
                                 ├─ GeminiEmbeddingProvider (default, free)
                                 └─ Ollama / OpenAI         (optional)
```
- Feature code depends only on the interfaces. A provider = one class + one env change.
- Our own message/tool types (not a vendor's), so prompts and tools are portable.
- Changing the embedding model means re-embedding everything — store `embeddingModel` with each vector.
- Operations: summarize, rephrase(tone), fixGrammar, translate(lang), draftReply, meetingSummary (structured JSON).
- Prompts live in one file, versioned.
- Per-user rate limit + max input length. Graceful "AI unavailable" fallback when the free quota runs out.

## 8. Reminders design (free-tier friendly)

- Reminders stored with `fireAt` (UTC).
- **While the app is open:** frontend polls `GET /reminders/due` every minute → in-app bell + browser `Notification`.
- **Recurring alarms:** the API computes the next `fireAt` after each fire/dismiss.
- **Background jobs** (trash purge, expiry reminder generation): `POST /internal/cron/*` protected by a secret header, triggered by **GitHub Actions cron** (free) — because the free API host sleeps.

## 9. Frontend stack

React 19 · TypeScript · Vite · MUI 7 · React Router 7 · TanStack Query · react-hook-form + zod (forms) · react-markdown · Firebase JS SDK.
