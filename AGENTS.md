# taskhold

A phone-first PWA for people who share a household: shared shopping lists, chores with reminders, meals, and private to-dos.

[ARCHITECTURE.md](ARCHITECTURE.md) explains the layers, data flow and lint rules in full. This file is the short map. [GLOSSARY.md](GLOSSARY.md) holds the domain's words; [docs/features.md](docs/features.md) the rules each feature follows (update it when you change one); [apps/web/DESIGN.md](apps/web/DESIGN.md) and [apps/web/PRODUCT.md](apps/web/PRODUCT.md) cover the UI tokens, components, and product constraints. [CODING_STANDARDS.md](CODING_STANDARDS.md) holds the review rules (the `pocock-code-review` skill applies them; the built-in `code-review` only hunts bugs), and [docs/TESTING_STANDARDS.md](docs/TESTING_STANDARDS.md) the testing rules.

## Commands

- `pnpm dev`: run the API (port 3000) and web app (port 5173); tees ANSI-stripped logs to `.data/logs/dev-latest.log` (`dev:api` and `dev:web` log to `dev-api-latest.log` and `dev-web-latest.log`)
- `pnpm check`: format check, lint, typecheck, repo invariants and dead-code check (`knip`). Run it before finishing any task (`pnpm check:fix` formats first). A hook refuses `git push` until it has passed on what's pushed, and refuses its output piped into a filter
- `pnpm verify`: everything `pnpm check` and the web, API, browser and e2e tests run, side by side in under a minute, without Docker (needs Postgres). One line per step, and the output of any that fail. A pass counts as `pnpm check` for the push hook, so run it instead when a change reaches further than one feature
- `pnpm test`: all tests (the API's need Postgres: `pnpm db:up`)
- `pnpm test:web`: web unit tests only (fast, no Postgres needed)
- `pnpm test:browser`: Vitest Browser Mode tests in headless Chromium for DOM-only wiring (`*.browser.test.tsx`)
- `pnpm test:api`: API integration tests only (needs Postgres: `pnpm db:up`)
- `pnpm test:invariants`: cross-package repo-invariant tests (also run by `pnpm check`), including the web app's bundle budgets (`test/bundle-size.test.ts`, which builds it: about 15 seconds) and the API's bundle (`test/api-bundle.test.ts`: under 15 MB deployed, no `node_modules`, Sentry still reporting)
- `pnpm test <feature>`: one feature's tests in both apps, e.g. `pnpm test chores`
- `pnpm test --since-last-run`: only tests affected by edits since the last run, plus any that failed last time (also works with `pnpm test:web` and `pnpm test:api`; use while iterating)
- `pnpm test:ci`: all tests, failing if a package runs none (what CI runs)
- `pnpm test:e2e`: runs the Playwright browser test (`e2e/`; needs Postgres) against the Docker image, which it builds and starts, or, where Docker isn't running, against the same production builds straight on Node (`e2e/serve.ts`)
- `pnpm contract:update`: after changing what a route accepts, a `*.schema.ts` response shape, or an offline change's variables or requests; rewrites `contract/api.json` and `contract/offline-changes.json`, which the API's contract test compares with main's (see [CODING_STANDARDS.md](CODING_STANDARDS.md#older-apps))
- `pnpm mutation`: Stryker mutation testing of the chore schedule rules (`chore-schedule.ts`, `shown-chores.ts`'s repeat mapping), about a minute; fails under 98%. Run it after changing those rules or their tests
- `pnpm screenshots [path ...]`: phone-sized screenshots of the demo household in light and dark, saved under `test-results/screenshots/` (needs `pnpm db:up`). Runs on its own free port and database, next to `pnpm dev`. Give them to UI reviewers so they see the screens instead of only reading code. `/lists/:first` is the demo's first list. `--scene <name>` plays a scene from `e2e/scenes.ts` instead, for a state a path can't reach (your own trip, a housemate's change arriving): add one there for what your change shows. `--offline` captures the pages offline, with the offline row showing; `--base-url http://localhost:5173` captures a running `pnpm dev`; `--focus-rings` saves nothing and fails if a container clips a focus ring, and `--tap-targets` if a tap can't reach a control across 44px, on every page and scene (CI runs both). Use it rather than writing your own Playwright script
- `pnpm icons`: redraws favicon.svg, the PWA icons and the push badge in `apps/web/public` from `LogoMark`, after changing the mark or its slab colours
- `pnpm format`: formats the repo with oxfmt (`pnpm format:check` is what `pnpm check` runs)
- `pnpm knip`: dead-code and unused dependency check (also run by `pnpm check`)
- `pnpm db:generate --name <what_changed>` then `pnpm db:migrate`: after changing a `*.table.ts`
- `pnpm auth:generate`: after changing Better Auth's config; rewrites `auth.table.ts`

## Cloud sessions

The cloud environment's setup script installs Node 26, pnpm and Postgres (without Docker, so skip `pnpm db:up`) and writes `apps/api/.env` with `DEMO_MODE=true`. The SessionStart hook (`.claude/hooks/session-start.sh`) puts Node 26 on `PATH`, sets `CHROMIUM_PATH` for the browser tests and `pnpm screenshots`, and starts Postgres if it isn't running. Docker isn't running there, so `pnpm test:e2e` and `pnpm verify` test the production builds without the image; only a Dockerfile change needs CI to check it. In development a demo isn't limited per address, so start as many as checking a change needs

## Layout

- `apps/api/src/features/<noun>/`: routes, service, repo, table, schema, errors, tests
- `apps/api/src/app.ts`: every router is mounted here, and nowhere else
- `apps/api/src/db/schema.ts`: re-exports every `*.table.ts`, listed by hand
- `apps/api/src/lib/`: infrastructure that knows no feature. No business logic
- `apps/api/test/`: shared test setup only (`harness.ts`, `global-setup.ts`)
- `apps/web/src/features/<noun>/`: api, queries, changes, hooks, components
- `apps/web/src/routes/`: thin TanStack file routes that compose feature components
- `apps/web/src/components/ui/`: shadcn primitives; never import a feature
- `apps/web/src/components/icons.ts`: every icon the app uses; import icons from here, never from `@phosphor-icons/react`
- `apps/web/src/lib/api.ts`: the typed RPC client; every API call goes through it

## Features

Folder names match in both apps and follow the API path (`/api/<feature>`). The web app's URLs are older than some of the names: `/lists` is shopping, `/personal` is todos, `/household/info` is house-info, `/household`, `/invite`, `/onboarding` and `/join` are households, and `/dashboard` only redirects to `/lists`.

- auth: Google sign-in through Better Auth, sign-out, account deletion
- households: create, join with an invite code, members, leave
- shopping: shared lists and items with categories, quick add (reads "2 milk" as milk, 2, and catches items already on the list), editing items, a photo on an item (kept on the phone for offline, `item-photos.ts` in both apps), offline ticks, "buy again" suggestions
- chores: shared chores with repeat rules, marking done, skipping a time or putting it off to tomorrow, history
- away: time away. A member plans days away for everyone going; chores that wait for them are held (the API sends the day home as the due date, `heldDueOn` in `chore-schedule.ts`), and they get no reminders. On `/household/away`, with a banner on Chores
- meals: the household's lunch for each day of the week, with a cook, ingredients and a note or link; Send to list puts ingredients on a shopping list (composed in `routes/_household/meals/`), and "Cook again" offers meals cooked before
- todos: private to-dos, can be moved to chores
- house-info: House info, the household's practical facts (Wi-Fi with a QR code, codes, contacts, notes), on `/household/info`. Lines can be shown as dots until their eye is tapped, and after someone leaves it lists the hidden entries they knew
- reminders: push reminders for chores (API scheduler and device settings)
- demo: try the app without signing in (`DEMO_MODE`). Each visitor gets an anonymous account and a sealed, seeded household with two made-up housemates, deleted after a day; a button has a housemate tick something off
- What's new (web only, `lib/whats-new.ts`, `/household/whats-new`): hand-written notes about changes people can see, one toast per device after it switches to a new version that has them, and "Check for a new version". Switching itself is silent (`components/NewVersionSwitch.tsx`)
- live (API only): server-sent change notifications. The web side is `lib/live-updates.ts`, which every feature may use
- viewer (API only): `GET /api/viewer`, who is signed in and their household, and account deletion. The web side is `features/auth/auth.api.ts`

## Conventions

- API files: `<feature>.<role>.ts`. Roles: `routes`, `service`, `repo`, `table`, `schema` (zod contract: request input and response shapes), `errors`, `middleware`, `scheduler`, `test`
- Web files: `<feature>.<role>.ts`. Roles: `api` (RPC calls), `queries` (query keys and queryOptions), `changes` (writes, declared with `defineChange` from `lib/offline-changes.ts`), `hooks`, `test`
- Domain logic that isn't a role gets a descriptive name: `invite-code.ts`, `chore-schedule.ts`
- Each web area has a `<singular>-commands.ts` (`shopping-commands.ts`, `chore-commands.ts`, `meal-commands.ts`, `todo-commands.ts`): plain functions taking the `QueryClient` that decide what each thing a person does sends and what its toast says, and run the changes. Hooks only hand it the client; components never import it at runtime (lint enforces it)
- A rule both apps need lives once in the API and the web app imports it through an export in `apps/api/package.json` (`chore-schedule.ts` as `@taskhold/api/chore-schedule`). Such a file imports types only
- A file name is used once per app for one thing: don't reuse a name from the other app for something unrelated
- Tests sit next to their source as `*.test.ts`
- Services never touch HTTP objects
- Errors: throw an `AppError` from the feature's `*.errors.ts`
- Layer, layout and naming rules are lint errors and repo invariants (`pnpm check`); their messages say what to do. See [ARCHITECTURE.md](ARCHITECTURE.md#enforced-by-lint-and-repo-invariants)
- Imports: `@/` means `apps/web/src`. It's the only alias; the API uses relative imports

## Do not edit

- `apps/web/src/routeTree.gen.ts`: generated by the TanStack Router plugin
- `apps/api/drizzle/*`: migrations; generate them with `pnpm db:generate`
- `apps/api/src/features/auth/auth.table.ts`: generated with `pnpm auth:generate`
- `apps/web/src/components/ui/*`: from the shadcn CLI; extend with variants, keep the files diffable

## Gotchas and invariants

- **Older apps:** installed apps keep running the previous build against the new API, and changes made offline wait on phones in their old shape. Design any change to what the API sends or accepts, or to a `defineChange`, for both: see [CODING_STANDARDS.md](CODING_STANDARDS.md#older-apps)
- **React Compiler is enabled** (`babel-plugin-react-compiler` in `apps/web`): skip manual `useMemo`/`useCallback` for ordinary renders; use them only when referential stability is needed at an effect or non-React boundary
- **RPC type flow:** `apps/web` references `apps/api/tsconfig.build.json` (`tsc -b`), so after editing API routes run `pnpm typecheck` from the repo root rather than `tsc --noEmit` inside `apps/web`
- **CI migration check:** CI runs `pnpm db:generate` and fails if `apps/api/drizzle` becomes dirty; always commit generated migrations with `*.table.ts` changes
- **CSP and imports:** Production CSP blocks runtime inline `<style>` tags (`apps/web/content-security-policy.ts`); local imports use `.ts`/`.tsx` extensions except generated `components/ui/*` and `routeTree.gen`

## Adding a feature

1. Contract: `<noun>.schema.ts` (zod schemas and inferred types)
2. Table and migration: `<noun>.table.ts`, re-exported from `db/schema.ts`, add any Drizzle relations in `apps/api/src/db/relations.ts`, then `pnpm db:generate`
3. Data access: `<noun>.repo.ts`
4. Logic: `<noun>.service.ts` and `<noun>.errors.ts`. A create that takes the app's own id goes through `createOnce` (`lib/create-once.ts`), which handles retries, the ceiling and ids that belong to someone else
5. Transport: `<noun>.routes.ts`, mounted in `app.ts`
6. Tests: `<noun>.test.ts`, including a 404 for another household on every route
7. Live updates, for data other people or devices see: add the topic to `apps/api/src/features/live/live-topics.ts` and announce each write: data a household shares is written through `householdsService.householdWrites(topic)` with `scope.changed()` (it holds the household and announces on commit), anything else calls `announce()` from the service. `pnpm check` then fails in the web app until the next two steps are done
8. Web: `<noun>.api.ts`, `<noun>.queries.ts`, `<noun>.changes.ts`, `<singular>-commands.ts` (tested with a real `QueryClient`), `<noun>.hooks.ts`, then components. Add the area to `AREAS` and `AREA_NAMES` in `lib/offline-changes.ts`, register its changes in `registerAllChanges` in `router.tsx`, and add its `components/*.tsx` glob to the area-components override in `.oxlintrc.json`
9. Route file under `routes/`, area colour tokens in `styles/globals.css` and `lib/theme.ts`, a nav entry in `components/layout/HouseholdShell.tsx`, and the area's dock add control in `routes/_household.tsx`
10. Add the feature to the Features list above, then run `pnpm check` and `pnpm test <noun>`
