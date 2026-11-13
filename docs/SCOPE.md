# AbhiSphere — Product Scope

> Single source of truth for **what** we build. Merged from all earlier drafts ("Segitae" blueprint + "AbhiSphere" overview) with conflicts resolved.
> Related: [ARCHITECTURE.md](ARCHITECTURE.md) (how) · [ROADMAP.md](ROADMAP.md) (order + learning) · [DEPLOYMENT.md](DEPLOYMENT.md) (where, free tier)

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
5. **AI as assistant** — a text enhancer, not an autonomous agent.
6. **Modular** — each module is independent (own API module, own frontend feature folder).
7. **Free to run** — the whole MVP must deploy on free tiers (see DEPLOYMENT.md).

---

## 3. Final decisions (conflicts resolved)

| # | Topic | Decision |
|---|---|---|
| D1 | Name | **AbhiSphere** (matches repo). Display name lives in one constant, easy to rename. |
| D2 | Login methods | **Email/password + Google + Microsoft** SSO (Firebase). |
| D3 | Reminders in MVP | **In-app** reminders + browser notifications + daily alarm. **Email = Phase 2.** |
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
- Advanced AI: voice input, TTS, OCR for documents, more tones
- Multi-currency conversion & localization (i18n)
- Offline PWA + sync
- Optional zero-knowledge vault (master password, client-side encryption)

## 7. Out of scope
- Teams / sharing / collaboration
- Native mobile apps (the PWA covers mobile)
- Payments / subscriptions
