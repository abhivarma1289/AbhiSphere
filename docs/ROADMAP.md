# AbhiSphere — Roadmap & Learning Plan

> This is a **learning project**. Every step follows the same loop:
>
> 1. **Explain** — what we're building, why, and the concepts involved (learn first if new)
> 2. **Implement** — small, reviewable changes
> 3. **Verify** — run it, test it, see it work
> 4. **Summarize** — write what was learned in the [Learning Log](#learning-log)
>
> Tick boxes as we go. One step ≈ one commit/PR.

---

## Current state (2026-11-11)

- ✅ Monorepo (pnpm), NestJS API + Mongo, Vite React + MUI web
- ✅ Firebase email/password + Google login, protected routes, logout
- ✅ Backend token verification (middleware), Tasks CRUD API scoped by user
- 🟡 Placeholder pages: Notes, Meetings, Expenses
- ⚠️ Known issues: no `ValidationPipe` (users can set `userId` via update → **ownership bug**), hard deletes, duplicated frontend auth code, Firebase init depends on a debug import, `/login` flicker

---

## 🎯 Current focus — AI Track (decided 2026-11-13)

The user already knows CRUD/full-stack. From here:
- **AI work = full learning mode** (explain → implement → verify → Learning Log).
- **Plumbing** (remaining CRUD, auth guard, UI pages) = built quickly with short notes, only as needed by the AI levels.

Stack decisions: **TypeScript in NestJS** · **Gemini free tier first** · **provider-agnostic** (`ChatProvider` / `EmbeddingProvider` interfaces; Claude / OpenAI / Ollama pluggable via env) · **MongoDB Atlas Local** (Docker) for vector search.

### L1 — LLM foundations
- [x] `ai` module: provider interfaces + Gemini provider + config (`AI_CHAT_PROVIDER`, `AI_CHAT_MODEL`, …)
- [x] Prompts in one place; operations: summarize, rephrase(tone), fix grammar, translate (+15 more)
- [x] Streaming responses (SSE) to the frontend — `POST /ai/transform/stream`, Stop, mid-stream errors
- [x] Structured output (JSON schema) — `POST /ai/extract-tasks`: any text → `{ tasks: [{ title, date, time, priority }] }` (Wave 3, 2026-12-10)
- [ ] Token usage + cost logging, per-user rate limit, graceful 429 handling — 429 handling ✅ (AiErrorFilter); logging + rate limit pending
- **Learn:** how LLM APIs work, messages/roles, system prompts, temperature, tokens & context window, streaming, structured output, provider abstraction

### V1 — Voice in the browser (after L1)
- [x] 🎤 mic button: Web Speech API → text into the AI box (Chrome/Edge; graceful fallback)
- [x] 🔊 speak answers with `speechSynthesis`, sentence-by-sentence; stop button — reads after the answer completes (while-streaming: later)
- [ ] `SpeechToText` / `TextToSpeech` interfaces on the frontend (browser = first implementation)
- **Learn:** voice pipeline (STT → LLM → TTS), browser speech APIs, mic permissions (https/localhost), streaming audio UX

### L1.5 — Conversations & memory (requested 2026-11-17)
- [x] Turn the one-shot AI Assistant into a chat: send full history as `messages[]` each turn
- [x] Store conversations in Mongo **per user (uid)**; list / open / continue (streaming)
- [x] 🗑 Delete a conversation + delete all — real delete from the DB, not just hidden
- [x] "New chat" button + conversation sidebar
- [ ] Auto-generated titles (cheap model call) — titles are the first words for now
- [x] Context-window strategy: keep last N (20) messages
- [ ] Summarize older messages instead of dropping them
- **Learn:** LLMs are stateless (history is re-sent every turn), growing token cost per turn, context-window limits, truncation vs summarization, titles via a small model
- **Why before L3:** RAG ("ask my notes") and agents are chats underneath — they plug into this layer

### L2 — Embeddings & semantic search
- [x] Switch Docker Mongo → Atlas Local (`mongodb/mongodb-atlas-local:8`)
- [x] Playground: embeddings + cosine (07), vector index + `$vectorSearch` + user filter (08)
- [x] Notes CRUD (API + page) — plumbing base for search
- [x] `EmbeddingProvider` interface + Gemini adapter (same pattern as `ChatProvider`)
- [x] Embed notes on create/update + backfill; "search by meaning" (`GET /notes/search?q=`, user filter + score threshold)
- [x] Notes page: search box (type or 🎤 voice, shared remembered speech language)
- **Learn:** embeddings, vector dimensions, cosine similarity, ANN indexes, re-embedding on change

### L3 — RAG ("Ask my notes & documents")
> Every input type ends up as **text → chunks → embeddings** in the same index: typed notes (L2), uploaded documents (L3), voice notes (V2). Search and "ask" work across all of them.
- [x] Ingestion pipeline: text/markdown/PDF → chunks → embeddings (batched, all-or-nothing, auto-retry on 429)
- [x] **Upload documents** (PDF, DOCX, TXT/MD) from the Notes page → extract text → saved as a note/document → chunked + embedded → searchable and askable *(requested 2026-11-19)* — original file kept (GridFS) with in-app View / Download
- [x] Scanned PDFs / images: extract text with a multimodal model (OCR) when there's no text layer
- [x] RAG in AI Chat: "Use my notes" → retrieve (vector) → prompt → answer **with [n] citations** (tap to open note)
- [x] Hybrid retrieval (vector + keyword, merged with RRF)
- [ ] Eval set: retrieval hit-rate + answer faithfulness
- **Learn:** chunking strategies, top-k, context stuffing, hybrid search, reranking, hallucination, evals

### V2 — Server-side voice (after L3)
- [x] Record with `MediaRecorder` → upload → server STT via provider (Gemini audio understanding first)
- [x] **Voice notes**: record (or upload an audio file) → transcribe → saved as a note → embedded like any other note *(requested 2026-11-19)*
- [x] Read aloud (🔊) + full-screen voice conversation in AI Chat — device voice (free); Gemini TTS needs billing (0 free quota)
- [ ] Server TTS provider (higher-quality voices), audio returned/streamed to the browser
- [x] Voice sound effects: soft generated chimes (start/stop listening, send, cancel), on/off in Profile *(requested 2026-12-10)*
- [x] Assistant voice picker (device voices, tone, speed, preview)
- [ ] Backend `SpeechToTextProvider` / `TextToSpeechProvider` interfaces (Gemini first; Whisper/ElevenLabs/local pluggable)
- **Learn:** audio formats & encoding, file uploads, multimodal models, provider swapping for audio

### L4 — Tool calling
- [ ] Chat assistant with tools: create task, list tasks, add expense, monthly spend, search notes
- [ ] Tools execute **as the logged-in user**; confirm before writes
- **Learn:** tool schemas, the tool loop, argument validation, human-in-the-loop

### L5 — Agents
- [ ] Hand-built agent loop (plan → act → observe), step/cost limits, conversation + long-term memory, tracing
- [ ] "Plan my week" agent; then compare with LangGraph.js
- [ ] Try Claude as provider for agent levels
- **Learn:** agent architectures, memory, guardrails, when NOT to use an agent

### V3 — Voice agent (after L4/L5)
- [ ] Voice → tools: "add a task to call mom tomorrow 6pm" → executes → spoken confirmation
- [ ] Realtime speech-to-speech conversation (Gemini Live API) with interruption (barge-in)
- **Learn:** latency budgets, voice activity detection, cascade vs speech-to-speech models, confirming actions by voice

### L6 — MCP
- [ ] AbhiSphere MCP server (tasks/notes/expenses tools) usable from Claude Desktop / Claude Code
- **Learn:** Model Context Protocol, tools/resources/prompts, auth for MCP

### L7 — Production AI
- [ ] Prompt-injection defenses (esp. RAG docs), output validation, caching, observability (Langfuse), cost dashboards
- **Learn:** AI security, evals in CI, monitoring

### 🌱 Product expansion — scope shared 2026-12-10 (not started; order is a suggestion)
- [ ] **Rename + identity:** AbhiSphere → *LifeVault / lifevault.ai* (name TBD) · new app icon with a letter mark (L or A, TBD) in the monochrome sphere style
- [ ] **Installable app (PWA):** manifest + icons, full-screen on the phone home screen; needed for push notifications
- [ ] **Home landing animation:** greeting → Ask bar → cards, staggered fade/rise (< 1s, first load only)
- [ ] **Merge Tasks into Notes ("Vault"):** one list with type filters (Notes · Tasks · Voice · Documents); any note can get a due time ⏰ + ✓; a "Today" view on Home
- [ ] **App-wide AI context:** one search index for notes, documents, tasks/reminders, chats (later expenses, meetings) → "what's pending this week?" works across everything (pairs with L4)
- [ ] **Reminders that reach you:**
  - [ ] A. PWA push notifications at the due time (free) — needs a server scheduler
  - [ ] B. WhatsApp / SMS reminder (small cost per message)
  - [ ] C. **AI phone call** to the user's verified number: AI voice reads the reminder, "remind me in 10 min" (Twilio / Exotel / Plivo — paid per minute; consent + Indian telecom rules) → fits L5/L6
- [ ] Voice sound effects (see V2)

### Plumbing needed along the way (built quickly)
- Before L1: auth guard + `@CurrentUser` (from 0.2), Notes CRUD + page
- Before L4: Expenses + Meetings CRUD
- Original Phase 0/1 below stays as the backlog.

---

## Phase 0 — Foundations (Auth & shell)

### 0.1 Security fix: validation & mass assignment ✅
- [x] Global `ValidationPipe` (whitelist, forbidNonWhitelisted, transform)
- [x] Tasks update never accepts `userId`
- [x] `:id` validated (`ParseObjectIdPipe`), query params validated (`ListTasksQueryDto`)
- [x] Tests prove the attack is blocked (`tasks.validation.spec.ts`)
- **Learn:** DTOs, class-validator, pipes, mass-assignment vulnerability

### 0.2 Backend auth refactor
- [ ] Global `AuthGuard` + `@Public()` + `@CurrentUser()`; remove middleware
- [x] Env validation at startup
- [x] Helmet + rate limiting (per user; AI routes stricter)
- **Learn:** Nest request lifecycle (middleware → guard → pipe → controller), JWT/ID tokens, decorators & metadata

### 0.3 Users & profile
- [ ] `users` module: upsert on first request, `GET/PATCH /me`
- [ ] Timezone, currency, theme fields
- **Learn:** Mongoose schemas, upsert, indexes

### 0.4 Frontend auth cleanup
- [ ] Single `lib/firebase.ts`, `lib/auth.ts`, `AuthProvider`/`useAuth`
- [ ] `apiClient` with token + 401 retry; TanStack Query setup
- [x] Remove debug globals (`window.getToken`, `pingHealth`) + explicit Firebase init import — 2026-12-10
- [x] Fix `/login` flicker — branded splash while the login check runs (2026-12-10)
- **Learn:** React context, custom hooks, token lifecycle, server-state caching

### 0.5 Login options
- [ ] Microsoft SSO (Azure app registration + Firebase provider)
- [ ] Password reset, email verification
- [x] Polished Login/Signup UI — friendly errors, show/hide password, strength meter, Google on both (2026-12-10)
- **Learn:** OAuth 2.0 / OpenID Connect basics, popup vs redirect flows

### 0.6 Shared conventions
- [ ] `packages/shared` types
- [ ] Base schema plugin: `userId`, `deletedAt`, timestamps; soft delete + restore pattern (apply to Tasks)
- [ ] Tags module
- **Learn:** Mongoose plugins, soft delete, monorepo packages

### 0.7 App shell & settings
- [ ] Responsive layout (sidebar ↔ bottom nav on mobile), theme toggle
- [ ] Settings page, onboarding (name/timezone/currency)
- [ ] Shared UI: EmptyState, ConfirmDialog, Toasts, loading skeletons
- **Learn:** MUI theming & breakpoints, layout routes, accessibility basics

### 0.8 App Lock
- [ ] Set/change PIN (hashed), unlock endpoint, short-lived unlock token
- [ ] Auto-lock timer, lock screen, failed-attempt throttling
- **Learn:** password hashing (bcrypt/argon2), session vs token, timers & visibility API

### 0.9 First deploy (deploy early!)
- [x] Atlas M0 + Cloud Run + Firebase Hosting, secrets in Secret Manager, CORS, rate limits — live 2026-12-11 (see DEPLOYMENT.md)
- [ ] GitHub Actions CI (lint, typecheck, test)
- **Learn:** CI/CD, environment config, CORS in production

## Phase 1 — Core modules

### 1.1 Dashboard (skeleton → filled as modules land)
### 1.2 Tasks — finish
- [ ] Category, archive, tags, filters (today/week/overdue/due soon/completed/archived), badges, UI
- **Learn:** date handling with timezones, query building, optimistic updates
### 1.3 Expenses
- [ ] CRUD, minor-unit amounts, monthly totals (aggregation), CSV export
- **Learn:** MongoDB aggregation pipeline, money handling, CSV streaming
### 1.4 Notes
- [ ] CRUD, markdown editor/preview, templates, search, `.md`/ZIP export
- **Learn:** text indexes, markdown rendering & sanitizing (XSS), file downloads
### 1.5 AI service + Notes AI tools
- [ ] Provider interface, Gemini provider, prompts, rate limit, error handling
- **Learn:** LLM APIs, prompt design, structured output, quotas
### 1.6 Meetings
- [ ] CRUD, day-grouped list, AI summary, action item → task
- **Learn:** cross-module services, structured JSON from AI
### 1.7 Vault
- [ ] Crypto service (AES-256-GCM envelope), credentials, links, documents (encrypted upload), audit log
- **Learn:** symmetric encryption, IVs & auth tags, key management, file uploads
### 1.8 Reminders & Alarms
- [ ] Reminder model, due polling, browser notifications, repeat rules, vault expiry reminders, GitHub Actions cron
- **Learn:** scheduling, Notification API, recurrence rules
### 1.9 AI Assistant tab
- [ ] Operations + tone presets, save as note
### 1.10 Global features
- [ ] Global search + ⌘K palette, Quick Add FAB, Trash page + purge job, JSON/ZIP export & import, PWA manifest, accessibility pass
- **Learn:** cross-collection search, keyboard UX, backups, PWA

### 1.11 Polish & launch
- [ ] Tests for critical paths, Sentry, uptime ping, seed data, README

## Phase 2+
See [SCOPE.md §6](SCOPE.md#6-phase-2-later).

---

## Learning Log

> After each step: what we built, key concepts, gotchas, links.

### 0.1 Validation & mass assignment — 2026-11-11
**Built:**
- `common/validation.ts`: one `createValidationPipe()` registered globally via `APP_PIPE`.
- `TasksService.update` copies an allow-list of fields instead of `{ ...dto }`.
- `ListTasksQueryDto` for `status/page/limit`; `ParseObjectIdPipe` on `:id`.
- 6 tests in `tasks.validation.spec.ts` (+ fixed the stale `app.controller.spec.ts`).

**Concepts:**
- **Request lifecycle:** Middleware → Guards → Interceptors → **Pipes** → Controller → Service.
- **DTO:** a class describing what a client *may* send. class-validator decorators are just metadata; **nothing runs them unless a ValidationPipe is active.**
- **Mass assignment** (OWASP API Top 10): spreading user input into a DB write lets attackers set fields you never meant to expose (here: `userId` → move a task into someone else's account).
- `whitelist` strips unknown props; `forbidNonWhitelisted` turns that into a 400; `transform` creates DTO instances and converts types (`"2"` → `2` with `@Type(() => Number)`).
- **Defense in depth:** validate at the edge **and** only write allow-listed fields in the service, so one mistake isn't a breach.
- `APP_PIPE` provider vs `app.useGlobalPipes()` in main.ts: the provider version also applies inside tests that build the module.
- A good security test **fails on the vulnerable code**. We verified that by temporarily restoring the old service.

**Gotchas:**
- Invalid ObjectIds cause Mongo `CastError` → 500. Validate ids → 400.
- Query params are always strings until transformed.
- Lint errors on `req: any` in the controller remain. They're fixed in 0.2 with `@CurrentUser()`.

**Read more:** NestJS docs → Pipes, Validation · OWASP API3:2023 Broken Object Property Level Authorization

<!-- template
### <step> — <date>
**Built:**
**Concepts:**
**Gotchas:**
**Read more:**
-->
