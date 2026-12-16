# AbhiSphere — Product Scope

> Single source of truth for **what** we build. Merged from all earlier drafts ("Segitae" blueprint + "AbhiSphere" overview) with conflicts resolved.
> Related: [ARCHITECTURE.md](ARCHITECTURE.md) (how) · [ROADMAP.md](ROADMAP.md) (order + learning) · [DEPLOYMENT.md](DEPLOYMENT.md) (where, free tier)

---

## 0. Status & plan — updated 2026-12-10

> One page to answer: **what's built, what's pending, what's new, and in what order we go.**
> Priority: **P1** = must (next) · **P2** = should · **P3** = nice / later.

### 0.1 ✅ Built so far

| Area | What works today |
|---|---|
| **Platform** | pnpm monorepo · NestJS API · React + MUI web · MongoDB Atlas Local (Docker) · Firebase login (email/password + Google) · every query filtered by the logged-in user · global validation (mass-assignment fix) |
| **AI core** | Provider-agnostic chat + embeddings (Gemini free tier) · AI Tools page (summarize, translate, tone… with streaming + Stop) · auto-retry when the AI is busy (429) |
| **AI Chat** | Conversations saved per user (list / open / delete) · memory = last 20 messages · **"Use my notes" (RAG)** with [n] citations that open the note · centred layout, sliding history, composer |
| **Search** | Search by meaning while you type · **hybrid search** (meaning + exact words, merged with RRF) |
| **Notes** | Create / edit / pin / delete · tags + tag filter chips · card grid · each note opens as its own screen |
| **Documents** | Upload PDF, DOCX, TXT, MD, photos · **OCR** for scans/photos · split into chunks + indexed · original file kept · in-app viewer (zoom) + download · retry indexing |
| **Voice** | Dictation with live waves everywhere · **voice notes** (record → AI transcript + title, Hindi/Telugu/Tamil in native script) · 🔊 read aloud (device voice) · **full-screen voice conversation** with the AI |
| **Tasks** | Basic: title, description, priority, due date, delete |
| **Design** | Mobile-first · bottom tabs on phones, collapsible sidebar on desktop · Home with greeting, Ask bar, quick actions, recent notes · Profile page · **Light / Dark / Auto × 6 colour themes** · ambient glow that pulses while the AI answers · phone Back gesture closes screens · `pnpm dev:phone` for real-phone testing |
| **Placeholders** | Meetings, Expenses (pages exist, no features yet) |

### 0.2 ⏳ Pending (from the earlier plan)

| Area | Pending items |
|---|---|
| AI track | Structured-output endpoint (L1) · token/cost logging + per-user AI rate limit (L1) · AI chat titles + summarizing old messages (L1.5) · RAG eval set (L3) · STT/TTS provider interfaces + server AI voice (V1/V2 — AI voice needs billing) · **tool calling (L4)** · agents (L5) · realtime voice agent (V3) · MCP server (L6) · production AI: injection defenses, monitoring, cost dashboards (L7) |
| Foundations | Auth guard + env validation + Helmet + rate limiting (0.2) · user profile on the server: timezone, currency (0.3) · frontend auth cleanup — ~~remove the `window.getToken` debug helper~~ ✅ (0.4) · password reset, email verification, Microsoft login, login screen polish (0.5) · shared types, soft delete + Trash, tags module (0.6) · App Lock PIN (0.8) · **first deploy + CI** (0.9) |
| Modules | Tasks: categories, archive, Today/Week/Overdue filters · **Expenses** (CRUD, monthly totals, CSV) · **Meetings** (CRUD, AI summary, action item → task) · **Vault** (encrypted credentials + documents) · **Reminders & alarms** · Notes: markdown preview, templates, export · global search ⌘K, Trash, backup export/import, accessibility, tests + Sentry |
| Design polish | ✅ done 2026-12-10 (Tasks redesign with ✓ complete + filters, AI Tools, Login/Sign-up, branded splash) |

### 0.3 🌱 New scope (shared 2026-12-10 — still growing)

| # | Feature | Notes |
|---|---|---|
| N1 | **Rename + new icon** ✅ | → **AuraOrbit**, planet logo with an open “A” (2026-12-10) |
| N2 | **Installable app (PWA)** ✅ manifest + icons (full install after deploy; service worker in Wave 5) | Home-screen icon, full-screen, required for push notifications |
| N3 | **Home landing animation** ✅ | Greeting → Ask bar → cards, staggered, < 1s, first load only |
| N4 | **Merge Tasks into Notes ("Vault")** ✅ 2026-12-10 | One list with filters (Notes · Tasks · Voice · Documents) · any note can get a due time ⏰ + ✓ · "Today" view on Home |
| N5 | **App-wide AI context** ✅ (2026-12-16) one search box (🔍) over notes/tasks/docs/voice + expenses + lend & borrow + chats · AI tools search_expenses + search_chats | One index for notes, documents, tasks/reminders, chats (later expenses, meetings) → "what's pending this week?" |
| N6 | **Reminders that reach you** | A: push notifications (free) → B: WhatsApp/SMS (small cost) → C: **AI phone call** to your verified number (paid per minute; consent + Indian telecom rules) |
| N7 | **Voice sound effects** ✅ | Soft generated chimes for listening / thinking, on/off in Profile |
| N8 | **Documents vault** (shared 2026-12-10) | Store certificates, ID cards, personal documents and their photos/scans · folders/categories (Identity, Education, Medical, Finance, Vehicle…) · expiry date → reminder · view/download/share · 🔒 **encrypted at rest**, behind **App Lock**, and **never sent to AI by default** (no OCR/embedding unless you switch it on per document) |
| N9 | **Password manager** (shared 2026-12-10) | Like Google Password Manager: site/app + URL + username + password (+ notes) · copy with one tap · show/hide · password generator · search · later: "open site", weak/reused-password check · 🔒 **encrypted** (AES-256-GCM, key never stored next to the data), behind **App Lock**, **never sent to AI**, never logged |
| N11 | **Wake word — "Hey Aura"** (shared 2026-12-10) | Say *"Hey Aura"* → the assistant starts listening and answers out loud (like "Hey Google" / "Hey Siri") · **while the app is open**: an on-device wake-word detector (e.g. Picovoice Porcupine, runs in the browser, audio never leaves the phone) → then the normal voice conversation · ⚠️ a website **can't listen in the background or with the screen off** — "works anywhere, phone locked" needs a **native Android app** (later, after deploy) · privacy: a visible "listening for Hey Aura" indicator + on/off switch · fits **Wave 6** (live voice) |
| N12 | **AI finds tasks in everything you save** (shared 2026-12-10) ✅ voice task · voice notes · uploads (2026-12-10) | After saving a **note, voice note, document or photo**, the AI scans it and pulls out to-dos with due dates (structured output → `[{ title, dueAt, priority }]`) · shown as **suggestions** ("✨ Found 2 tasks — Add both") so you stay in control (AI can misread) · later a setting "auto-add from voice notes" · **Wave 3** (L1 structured output + L4 tools — your code) |
| N13 | **Rich reminders** (shared 2026-12-10) | Per task: at due time · before (10 min / 30 min / 1 h / 1 day) · **repeat every N (e.g. 1 hour) until done** · repeat until the due date · custom times · settings stored from **Wave 3**, delivered in **Wave 5** (scheduler + push → WhatsApp → AI phone call, N6) |
| N10 | **Assistant voices** (shared 2026-12-10) ✅ device voices + tone + speed + preview · ⏳ natural cloud voices (Google Cloud TTS — needs a card; Telugu/Tamil missing on Mac) | Pick the AI's voice: **female / male / other** + language, with a "preview" button · now: the device's built-in voices (free) · later: natural AI voices (Gemini / ElevenLabs — paid) |
| N14 | **Money auto-sync** (shared 2026-12-15) ✅ step 1: statement import (PDF incl. password · CSV · photo → AI reads + categorises → review → import; duplicates skipped; learns your categories; numbers masked; file never stored) | ✅ time captured when the statement prints it · ✅ step 2 Gmail bank alerts (Apps Script in your own Gmail, every 15 min) · ✅ step 3 SMS (MacroDroid → /sync/sms) — rule-based parser (no AI), exact time, bank + last 4, dedupe, learned categories · step 4: monthly trends / "30% more on food" · ❌ UPI/Account Aggregator APIs (need RBI licence) · ⚠️ real statements only after the **paid Gemini key** |
| N15 | **Borrow / lend & splits** (shared 2026-12-15) ✅ borrowed/lent + return-by, part payments, settle, per-person net, split a bill (my share → Expenses), phone contact picker, WhatsApp reminder link, AI add_debt + list_debts · ⏳ push reminder on the return date (Wave 5) | "Took ₹6k from Jagadesh, return in 1 month" — by hand or via AI · who owes whom, due date → reminder (N13) · settle / partial repayments · split a bill between people · **pick the person from phone contacts** (Contact Picker API, Android Chrome) · better descriptions |
| N17 | **Expense analysis** (shared 2026-12-15) ✅ month/year/custom · bank filter + per bank · tap category → entries · newest/highest · custom categories · vs previous period + month-by-month trend | Filters: month · year · custom range · bank/account (picked on statement upload, automatic from sync) · spent/received per bank · **tap a category → all its entries**, sort by highest / newest · custom categories · comparisons (this vs last month, category trends) |
| N16 | **Expense export: PDF + Excel** (shared 2026-12-15) ✅ built on the phone, lazy-loaded | Colourful statement-style PDF (totals, category chart, entries by day) + real .xlsx (not just CSV) |

### 0.4 🧭 Order we'll go (waves)

Each wave ends with something you can **use on your phone**. AI parts stay in learning mode (you write the core); plumbing and UI I build.

| Wave | Goal | What's in it | Priority |
|---|---|---|---|
| **0. Quick safety** ✅ | Close a risk | Remove `window.getToken` debug helper — **done 2026-12-10** | **P1** |
| **1. Identity & feel** ✅ | Looks and feels like a real app | ~~N1 rename + icon~~ ✅ · ~~N2 PWA~~ ✅ · ~~N3 Home animation~~ ✅ · ~~polish Tasks / AI Tools / Login~~ ✅ · ~~N7 sound effects~~ ✅ · ~~N10 voice picker (device voices)~~ ✅ · smooth page transitions ✅ | **P1** |
| **2. One Vault** ✅ | Notes and tasks in one place | N4 merge (due time + ✓ on any note) · Today view · task filters (Today / Week / Overdue) | **P1** |
| **3. AI knows & acts** *(L4)* — in progress: ✅ tool calling: list tasks by date/status · ✅ add task/note + mark done (propose → confirm card, voice "yes") · ✅ "search outside my notes" · ✅ self-heal search index (2026-12-15) · ✅ AI chat titles · ✅ N13 reminder settings stored (at due · before · repeat every N until done/due · custom; editor sheet + AI "remind me every hour") — delivery in Wave 5 · ✅ N14 step 1 statement import + entry time · ✅ Expenses (add/edit/delete, month totals spent·received·saved, by category, CSV; AI: "spent 250 on lunch" → card, "how much on food?" → expense_summary) | Ask and act across the whole app — **+ N12 AI finds tasks in notes/voice/docs/photos (suggest → confirm) · N13 reminder settings** | N5 app-wide index (tasks already searchable + the AI sees done/due; "what's pending today?" needs a **tool** — RAG can't filter by date) · **tool calling**: "remind me to pay rent on Friday" creates it, with confirm · Expenses CRUD (so the AI can track spending) · structured output · AI chat titles | **P1** |
| **4. Go live** ✅ 2026-12-11 | Works outside home Wi-Fi — **live at https://abhisphere-1289.web.app** (Cloud Run Mumbai + Firebase Hosting + Atlas M0 Mumbai) | Auth guard, env validation, Helmet + rate limits, AI cost logging · CI · **deploy** (Atlas + Render + Vercel) · real domain | **P1** |
| **5. Reminders that reach you** | Never miss a reminder | Server scheduler · **N13 rich reminders (before · repeat every hour until done · custom)** · N6-A push notifications · repeat rules · snooze · then N6-B WhatsApp/SMS | **P2** |
| **6. Agents & live voice** *(L5, V3)* | The AI plans and talks naturally | Agent loop ("plan my week") · realtime voice with interruption · **N11 "Hey Aura" wake word** · **N6-C AI phone calls** · server AI voice (when billing is on) | **P2** |
| **7. Secure Vault & more** — ✅ App Lock (PIN + fingerprint, 2026-12-16) · ✅ Documents vault built (envelope AES-256-GCM, folders, expiry reminders, share) — needs ./scripts/setup-vault.sh | Your private documents and passwords, safely | **App Lock (PIN)** first · N8 **Documents vault** · N9 **Password manager** (both encrypted, never sent to AI) · Meetings (+ AI summary → tasks) · Trash + export/import · Microsoft login, password reset | **P2** — only **after** Wave 4 (security hardening) |
| **8. Production & extras** *(L6, L7)* | Robust and connected | MCP server (use LifeVault from Claude) · injection defenses, evals, monitoring · Phase 2 list (§6) | **P3** |

**Why this order:**
- Wave 2 comes before Wave 3 because the AI is simpler when tasks and notes are one kind of item.
- Wave 4 (deploy) comes before Wave 5 because reminders need a server that's **always on**, not your laptop.
- Phone calls come last because they cost money and need an always-on server plus consent rules.
- **Passwords and personal documents wait for Wave 7 on purpose:** they need App Lock, encryption keys kept outside the database and the security hardening from Wave 4 first. Building them on an unhardened app would put your most sensitive data at risk.

> ✍️ **Scope is still growing.** New ideas get added to §0.3 with a date, then placed into a wave.

---

## 1. What it is

A **personal productivity & life-management web app** — one place for your personal life admin:
tasks, meetings, expenses, notes, AI writing help, a secure vault, reminders, and a dashboard.

**Users:** individuals (professionals, students, freelancers). **Not** a team/company tool.

## 2. Core principles

1. **Personal-first** — everything belongs to one user.
2. **User-owned data** — *every user can only access their own data.* (The #1 technical rule.)
3. **Security-conscious** — vault data encrypted, app lock, no secrets sent to AI.
4. **Simple but powerful** — easy at first glance, depth later.
5. **AI as assistant** — started as a text enhancer; from L4 it can **act** (create tasks/reminders) but always **asks before writing** (human-in-the-loop).
6. **Modular** — each module is independent (own API module, own frontend feature folder).
7. **Free to run** — the whole MVP must deploy on free tiers (see DEPLOYMENT.md).

---

## 3. Final decisions (conflicts resolved)

| # | Topic | Decision |
|---|---|---|
| D1 | Name | **AuraOrbit** (short: *Aura*) — decided 2026-12-10, was AbhiSphere. Lives in one constant (`apps/web/src/config/brand.ts`). Logo: a planet (sphere + orbit ring + violet moon) with an open “Λ” — the ring is its crossbar; app icon = white planet on black. Repo/folder names unchanged. |
| D2 | Login methods | **Email/password + Google + Microsoft** SSO (Firebase). |
| D3 | Reminders in MVP | **In-app** reminders + push notifications + daily alarm. **WhatsApp/SMS, AI phone calls, email = later** (N6, waves 5–6). |
| D4 | Dashboard journal widget | **Removed from MVP** (Journal is Phase 2). |
| D5 | Vault links | MVP = **link groups** (folders). "Routines" = Phase 2. |
| D6 | Collaboration | **Dropped** — conflicts with personal-first. |
| D7 | Multi-currency / localization | **Phase 2.** MVP stores a `currency` field (default from profile) so we don't migrate later. |
| D8 | Task fields | Include **category, archive, overdue filter** in MVP. |
| D9 | Delete behaviour | **Soft delete everywhere** (`deletedAt`) → Trash with 30-day restore. |
| D10 | Vault encryption | **Server-side AES-256-GCM envelope encryption** (details in ARCHITECTURE.md §6). |
| D11 | App Lock | PIN (hashed server-side) + auto-lock timer. Biometric via **WebAuthn/passkeys** (end of MVP, optional). |
| D12 | Tags | One shared **`tags` collection** per user, referenced by all modules. |
| D13 | Search | Searches titles/body/tags. **Never searches vault secrets** (they're encrypted). |
| D14 | AI | One shared backend **AI service** with a provider interface. Default provider = **Gemini free tier**; OpenAI pluggable. Vault data never sent. Per-user rate limit. |
| D15 | Timezone | Stored in user profile; drives "Today/This week" filters and alarms. |
| D16 | Account deletion | "Delete my account + all data" included in MVP (Settings). |
| D17 | Focus (2026-11-13) | **AI-first.** Priority is the AI track in ROADMAP.md (LLM → embeddings → RAG → tools → agents → MCP). CRUD modules are built only as data/tools for AI. |
| D18 | AI language | **TypeScript inside NestJS** (no separate Python service). |
| D19 | AI providers | **Provider-agnostic** interfaces for chat + embeddings, chosen via env. Start with **Gemini (free)**; Claude/OpenAI/Ollama pluggable. |
| D20 | Vector store | **MongoDB Atlas Local** (Docker) locally, Atlas M0 in prod — vector search in the same DB. |
| D21 | Voice | **Voice in + voice out for AI** (not only keyboard). Provider-agnostic STT/TTS. Levels V1 (browser) → V2 (server) → V3 (voice agent / realtime). See ROADMAP. |

---

## 4. MVP modules (Phase 1)

### 4.0 Auth & Profile
- Sign up / login: email+password, Google, Microsoft
- Password reset, email verification
- Sign out, protected routes, backend token verification
- Profile: display name, avatar, timezone, currency, theme
- **App Lock:** set/change PIN, lock scope (vault-only / whole app), auto-lock timer

### 4.1 Dashboard
- Today's tasks (due + overdue)
- This month's spend (credit / debit / savings)
- Upcoming meetings (next 7 days)
- Vault expiries (next 30 days)
- Quick add (task / expense / note / meeting)

### 4.2 Tasks
- CRUD: title, description, due date, priority, status, category, tags
- Complete, archive, soft delete
- Filters: Today · This week · Overdue · Due soon · Completed · Archived
- Due-soon / overdue badges

### 4.3 Expenses
- CRUD: date, amount, type (credit/debit), category, note, currency
- Monthly totals (credit, debit, savings = credit − debit)
- Month picker
- CSV export (selected month)

### 4.4 Notes
- CRUD: title, Markdown body (editor + preview), tags
- Search
- Templates: daily log, meeting notes, blank
- AI tools: summarize, rephrase, fix grammar, translate
- Export: single `.md`, all notes as ZIP

### 4.5 Meetings
- CRUD: title, start/end, attendees, location/link, notes, tags
- AI summary → key points + action items
- "Convert action item → task"
- List view grouped by day (calendar view = Phase 2)

### 4.6 Vault
- **Documents:** upload PDFs/images (encrypted), metadata, expiry date → expiry reminders
- **Credentials:** site/app, URL, username, password (encrypted), notes, tags, copy-to-clipboard, show/hide, password generator
- **Links:** bookmarks in named groups
- Requires App Lock unlock to view

### 4.7 Alarms & Reminders
- Reminders linked to tasks, meetings, vault expiries (+ standalone)
- Daily alarms with repeat (daily / weekdays / custom days)
- In-app notification bell + browser Notification API
- Snooze / dismiss (basic)

### 4.8 AI Assistant
- Text box → Rephrase / Summarize / Fix grammar / Translate / Draft reply
- Tone presets: Office, Casual, Family
- Copy result, "save as note"

### 4.9 Global features
- Global search (Ctrl/⌘+K command palette — doubles as quick add)
- Tags across modules
- Quick Add FAB
- Trash (30-day restore, auto-purge)
- Settings page
- Responsive (desktop / tablet / mobile), light/dark theme
- Accessibility: keyboard nav, ARIA labels, font scaling, high contrast
- Export/import: full JSON backup (ZIP), CSV (expenses), Markdown (notes)
- **Installable PWA** (manifest + icons — no offline sync yet)

---

## 5. Added for a complete, production-quality app

Not in the original drafts, but needed for a real, deployable app:

| Area | Addition |
|---|---|
| UX | Empty states, loading skeletons, error toasts, confirm dialogs, onboarding (first-login setup: name, timezone, currency) |
| Data fetching | TanStack Query (caching, retries, optimistic updates) on the frontend |
| Shared code | `packages/shared` — shared TypeScript types/enums between API and web |
| Security | Helmet headers, rate limiting (`@nestjs/throttler`), input validation whitelist, env validation, vault access audit log |
| Quality | API unit + e2e tests (Jest), web tests (Vitest), lint + typecheck in CI (GitHub Actions) |
| Ops | Health check, structured logs, error tracking (Sentry free), uptime monitor |
| Dev | Seed script with demo data, `.env.example` files |
| Docs | These docs + a learning log after each step |

---

## 6. Phase 2+ (later)

- Routines / Quick Actions
- Journal / Daily Log (mood, gratitude, AI weekly summary, streaks) + dashboard widget
- Contacts (light CRM, link to meetings/notes, AI follow-ups)
- Unified Calendar (tasks + meetings + expiries; month/week; drag to edit; Google/Outlook sync)
- Analytics & Insights (spending trends, task stats, mood)
- Habits tracker
- Budgets & recurring expenses, charts
- Advanced reminders: email (Resend), push, digest, custom tones, DND
- Advanced AI: ~~voice input, TTS, OCR for documents~~ (done) · more tones
- Multi-currency conversion & localization (i18n)
- Offline PWA + sync
- Optional zero-knowledge vault (master password, client-side encryption)

## 7. Out of scope
- Teams / sharing / collaboration
- Native mobile apps (the PWA covers mobile)
- Payments / subscriptions
