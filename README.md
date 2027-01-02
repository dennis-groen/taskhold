# taskhold

A phone-first, offline-capable PWA for people who share a household: shared shopping lists, repeating chores with push reminders, the week's lunches, the Wi-Fi password and door codes, and private to-dos.

Built as a TypeScript monorepo with a Hono API, Drizzle ORM on PostgreSQL 18, a Vite + React 19 frontend, and a shared package (`packages/core`) that holds the offline changes, queries and rules apart from any screen, deployed as a single self-hostable Docker image.

**[Try the demo →](https://taskhold.lunexa.dev)** No sign-up: you get a household of your own with two made-up housemates and two months of history, deleted after a day. Open it on a phone, or in a narrow window.

| Today                                                                                                                  | Shopping                                                                                                                                   | A list                                                                                                                     | Chores                                                                                                      | Meals                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| <img src="docs/screenshots/today.webp" alt="Today, with what's late and due and a housemate out shopping" width="200"> | <img src="docs/screenshots/lists.webp" alt="Shopping lists overview, with a housemate out shopping and Buy again suggestions" width="200"> | <img src="docs/screenshots/list.webp" alt="A grocery list grouped by aisle while a housemate is out shopping" width="200"> | <img src="docs/screenshots/chores.webp" alt="Chores grouped into overdue, today and this week" width="200"> | <img src="docs/screenshots/meals.webp" alt="The week's lunches with who cooks each one" width="200"> |

| To-dos                                                                   | Household                                                                                                     | House info                                                                                                                              | Dark mode                                                                           |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| <img src="docs/screenshots/todos.webp" alt="Private to-dos" width="200"> | <img src="docs/screenshots/household.webp" alt="The household page with its people and settings" width="200"> | <img src="docs/screenshots/house-info.webp" alt="House info with the Wi-Fi, a door code, the landlord's number and a note" width="200"> | <img src="docs/screenshots/chores-dark.webp" alt="Chores in dark mode" width="200"> |

## What it does

- **Today:** what's late, what's due, what's for lunch and who's out shopping or away, on the page the app opens on.
- **Shared shopping lists:** quick add that reads "2 milk" and pasted lists, items grouped into supermarket aisles in your shop's order, a photo on an item, and "Buy again" suggestions from what the household has bought before. Tell the others you're going shopping, or join them and see which aisle they were last in, and what they add meanwhile reaches your phone.
- **Repeating chores:** the next due date counts from when a chore was done, or falls on set days for things like bin day. Skip one or put it off to tomorrow, assign it to someone, and see who did it last.
- **Meals:** plan the household's lunch for each day of the week, with a cook, ingredients and a note or link. Send the ingredients for one lunch or the whole week to a shopping list, and pick from meals you've cooked before.
- **Time away:** plan the days you're gone, and chores that are yours wait until you're home.
- **House info:** the Wi-Fi with a QR code for guests, door codes, contacts and notes. After someone leaves the household, it lists the hidden passwords and codes they knew.
- **Private to-dos:** visible only to the person who wrote them, once or repeating like chores, and one tap turns one into a household chore.
- **Reminders:** one push notification a day with your chores and to-dos that are due, at a time you pick.
- **Households:** join with an 8-character invite code or a link. If the owner leaves, the member who joined earliest takes over. The code is replaced whenever someone leaves or is removed.
- **Works offline:** the installed app opens without a connection, and most changes made meanwhile are sent when it's back.

## Engineering highlights

- **Multi-instance real-time sync:** PostgreSQL `LISTEN/NOTIFY` bridged to Server-Sent Events (`/api/live`). Notifications are sent inside DB transactions so clients never hear about rolled-back writes, and carry only topic names so all data still goes through normal auth checks.
- **Offline-first mutations & idempotency:** Declarative write queue (`defineChange`) persisted to `localStorage` (item photos to IndexedDB) with optimistic UI updates, client-chosen UUIDs so retried creates never duplicate, and versioned schema guards. A contract test replays the requests older installed apps send and fails on a change that would break them.
- **Concurrency & integrity:** Row-level `FOR UPDATE` locking for household membership transitions, per-identity invite brute-force throttling, and database-claimed daily reminder sends so overlapping runs or multiple instances never double-notify.
- **Encryption at rest:** House info and item photos are sealed with AES-256-GCM, each value bound to its household and id.
- **Defense-in-depth security:** `__Host-` session cookies over HTTPS, same-origin CSRF checks, unused Better Auth endpoints switched off, build-time SHA-256 Content Security Policy Vite plugin, SSRF-hardened Web Push endpoint allowlist with secret-verified device ownership, and trusted-proxy IP chain parsing.
- **Observability & guardrails:** Wide-event canonical JSON logging with Pino (tail-sampled, secret-redacted), end-to-end typed Hono RPC, strict `oxlint` rules (over 180, including import boundaries between layers and features), `knip` dead-code checks, and cross-package architectural invariant tests (`test/repo-invariants.test.ts`).

## Tech stack

| Layer            | Stack                                                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **API**          | Node.js 26 (`Temporal`), TypeScript, Hono, Drizzle ORM, PostgreSQL 18, Zod                                                                                   |
| **Auth & Push**  | Better Auth (Google OAuth), Web Push (VAPID), Pino wide-event logging, optional Sentry                                                                       |
| **Web**          | Vite 8, React 19 (React Compiler), TanStack Router & Query, Tailwind v4, shadcn/Base UI, `vite-plugin-pwa`                                                   |
| **Quality & CI** | Vitest (real Postgres API integration tests, web unit and browser tests), fast-check, Stryker, Playwright, `oxlint`, `oxfmt`, `knip`, GitHub Actions, Docker |

## Structure

```
apps/
  api/   Hono on Node, port 3000, routes under /api
         Better Auth (Google) + Drizzle ORM on Postgres
  web/   Vite + React 19 + React Compiler + TanStack Router, port 5173, proxies /api to the API
```

Both apps are organized in feature slices, with routes, services and repos on the API side.

- [docs/features.md](docs/features.md): how each part of the app works (shopping, chores, time away, meals, to-dos, House info, households, reminders, live updates and offline changes)
- [docs/operations.md](docs/operations.md): deploying, security headers, limits and logging
- [docs/development.md](docs/development.md): the typed API client, migrations, tests, CI and scripts
- [ARCHITECTURE.md](ARCHITECTURE.md): the layers, data flow and lint rules in full
- [docs/adr](docs/adr): decisions and why they were made
- [GLOSSARY.md](GLOSSARY.md): the domain terms
- [AGENTS.md](AGENTS.md): the short contributor map

## Getting started

Requires Node 26+ (for its built-in `Temporal`), pnpm 12 and Docker.

```bash
pnpm install
pnpm db:up        # start Postgres in Docker
cp apps/api/.env.example apps/api/.env
```

Fill in `apps/api/.env`:

- `BETTER_AUTH_SECRET`: generate one with `pnpm --filter @taskhold/api exec auth secret`
- `DATA_ENCRYPTION_KEY`: generate one with `openssl rand -base64 32`
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`: create an OAuth client ID (Web application) in Google Cloud Console under APIs & Services > Credentials, with
  - Authorized JavaScript origin: `http://localhost:5173`
  - Authorized redirect URI: `http://localhost:5173/api/auth/callback/google`

To look around without a Google client, put any text in the two Google settings and add `DEMO_MODE=true`: the sign-in page then offers the [demo](#demo). Reminders also need a VAPID key pair ([how to make one](docs/features.md#reminders)).

Then apply the migrations and start both apps:

```bash
pnpm db:migrate
pnpm dev          # runs api and web in parallel
```

Open http://localhost:5173.

In VS Code, install the recommended Oxc extension to format and lint on save.

The other scripts (tests, migrations, Drizzle Studio) are listed in [docs/development.md](docs/development.md#scripts).

## Demo

With `DEMO_MODE=true`, the sign-in page offers **Try the demo**. `POST /api/demo` signs the visitor in with a throwaway anonymous account (Better Auth's anonymous plugin, whose own `/sign-in/anonymous` route stays switched off) and seeds a household of their own (`features/demo`):

- **"The Flat"**, with two made-up housemates, Noor and Sam, who have no way to sign in. Four lists with Noor out shopping, two months of shopping trips for _Buy again_, ten chores with history (overdue, due today, one-offs), this week's lunches partly planned after five weeks of earlier ones, four House info entries, and six private to-dos, all dated from today.
- **Housemate's turn** in the demo banner has Noor tick the oldest item off (or add one), through the shopping service and live updates as a real person's change would arrive.
- **Sealed:** a demo account can't start, join or leave a household or turn on notifications, and nobody can join a demo household with its code. _End the demo_ (Household or Account) deletes it at once; otherwise the API deletes demos after 24 hours (`demo.scheduler.ts`, every 10 minutes).
- **Separate:** each demo is its own household with its own housemates, so the usual household scoping keeps demos apart; a test checks that one demo can't see or change another's.
- **Limits**, counted in Postgres so they hold across instances:
  - five demos at once per client IP (an IPv6 address by its /64), counted by household so signing out doesn't free one (`TOO_MANY_DEMOS`, 429; not counted when `NODE_ENV` is development);
  - 500 demo households at once (`DEMO_FULL`, 503). Both are checked before anything is written, and again under a Postgres advisory lock while seeding, so a burst of requests can't slip past them;
  - 1,000 changes per demo (`DEMO_BUDGET_SPENT`, 429), on top of the usual caps. Every change writes at most a couple of rows and no endpoint takes a batch, so one demo stays at a few thousand rows however it's driven. Reading and ending a demo aren't counted.

## Contributing

taskhold is a personal project, but issues and suggestions are welcome. For anything bigger than a small fix, please open an issue before a pull request. [AGENTS.md](AGENTS.md) and [ARCHITECTURE.md](ARCHITECTURE.md) explain the conventions, and `pnpm check` and `pnpm test` must pass. Report security issues privately as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
