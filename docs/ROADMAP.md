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

## Phase 0 — Foundations (Auth & shell)

### 0.1 Security fix: validation & mass assignment ✅
- [x] Global `ValidationPipe` (whitelist, forbidNonWhitelisted, transform)
- [x] Tasks update never accepts `userId`
- [x] `:id` validated (`ParseObjectIdPipe`), query params validated (`ListTasksQueryDto`)
- [x] Tests prove the attack is blocked (`tasks.validation.spec.ts`)
- **Learn:** DTOs, class-validator, pipes, mass-assignment vulnerability

### 0.2 Backend auth refactor
- [ ] Global `AuthGuard` + `@Public()` + `@CurrentUser()`; remove middleware
- [ ] Env validation at startup
- [ ] Helmet + rate limiting
- **Learn:** Nest request lifecycle (middleware → guard → pipe → controller), JWT/ID tokens, decorators & metadata

### 0.3 Users & profile
- [ ] `users` module: upsert on first request, `GET/PATCH /me`
- [ ] Timezone, currency, theme fields
- **Learn:** Mongoose schemas, upsert, indexes

### 0.4 Frontend auth cleanup
- [ ] Single `lib/firebase.ts`, `lib/auth.ts`, `AuthProvider`/`useAuth`
- [ ] `apiClient` with token + 401 retry; TanStack Query setup
- [ ] Remove debug globals (dev-only), fix flicker
- **Learn:** React context, custom hooks, token lifecycle, server-state caching

### 0.5 Login options
- [ ] Microsoft SSO (Azure app registration + Firebase provider)
- [ ] Password reset, email verification
- [ ] Polished Login/Signup UI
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
- [ ] Atlas, Render, Vercel, env vars, CORS, Firebase domains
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
