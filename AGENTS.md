# taskhold

A phone-first PWA for people who share a household: shared shopping lists, chores with reminders, meals, and private to-dos. An Android app (`apps/mobile`, Expo) is being built on the same core: sign-in and the shopping lists so far.

[ARCHITECTURE.md](ARCHITECTURE.md) explains the layers, data flow and lint rules in full. This file is the short map. [GLOSSARY.md](GLOSSARY.md) holds the domain's words; [docs/features.md](docs/features.md) the rules each feature follows (update it when you change one); [apps/web/DESIGN.md](apps/web/DESIGN.md) and [apps/web/PRODUCT.md](apps/web/PRODUCT.md) cover the UI tokens, components, and product constraints. [CODING_STANDARDS.md](CODING_STANDARDS.md) holds the review rules (the `pocock-code-review` skill applies them; the built-in `code-review` only hunts bugs), and [docs/TESTING_STANDARDS.md](docs/TESTING_STANDARDS.md) the testing rules.

## Commands

- `pnpm dev`: run the API (port 3000) and web app (port 5173); tees ANSI-stripped logs to `.data/logs/dev-latest.log` (`dev:api` and `dev:web` log to `dev-api-latest.log` and `dev-web-latest.log`)
- `pnpm check`: format check, lint, typecheck, repo invariants and dead-code check (`knip`). Run it before finishing any task (`pnpm check:fix` formats first). A hook refuses `git push` until it has passed on what's pushed, and refuses its output piped into a filter
- `pnpm lint:comments`: fails on any comment without an external URL, suppressions included (part of `pnpm lint` and `pnpm check`; see [CODING_STANDARDS.md](CODING_STANDARDS.md#comments))
- `pnpm test`: all tests (the API's need Postgres: `pnpm db:up`)
- `pnpm test:web`: web unit tests only (fast, no Postgres needed)
- `pnpm test:core`: the shared package's unit tests only (changes, commands, offline copy, rules; fast, no Postgres or browser needed)
- `pnpm test:mobile`: the Android app's tests only (Jest; fast, no phone, Postgres or browser needed)
- `pnpm test:browser`: Vitest Browser Mode tests in headless Chromium for DOM-only wiring (`*.browser.test.tsx`)
- `pnpm test:api`: API integration tests only (needs Postgres: `pnpm db:up`)
- `pnpm test:invariants`: cross-package repo-invariant tests (also run by `pnpm check`), including the web app's bundle budgets (`test/bundle-size.test.ts`, which builds it: about 15 seconds) the Android app's bundle (`test/phone-bundle.test.ts`: Metro finds every import; about 15 seconds) and the API's bundle (`test/api-bundle.test.ts`: under 15 MB deployed, no `node_modules`, Sentry still reporting)
- `pnpm test <feature>`: one feature's tests in every package, e.g. `pnpm test chores`
- `pnpm test --since-last-run`: only tests affected by edits since the last run, plus any that failed last time (also works with `pnpm test:core`, `pnpm test:web` and `pnpm test:api`; the Android app's always all run; use while iterating)
- `pnpm test:ci`: all tests, failing if a package runs none (CI runs the same tests over its jobs)
- `pnpm test:e2e`: builds and starts the Docker image, then runs the Playwright browser test against it (`e2e/`; needs `pnpm db:up` and Docker)
- `pnpm contract:update`: after changing what a route accepts, a `*.schema.ts` response shape, or an offline change's variables or requests; rewrites `contract/api.json` and `contract/offline-changes.json`, which the API's contract test compares with main's (see [CODING_STANDARDS.md](CODING_STANDARDS.md#older-apps))
- `pnpm mutation`: Stryker mutation testing of the chore schedule rules and the chore and to-do moves built on them (`chore-schedule.ts`, `repeat-columns.ts`, `chore-moves.ts`, `todo-moves.ts`), about a minute; fails under 98%. Run it after changing those rules or their tests
- `pnpm screenshots [path ...]`: phone-sized screenshots of the demo household in light and dark, saved under `test-results/screenshots/` (needs `pnpm db:up`). Runs on its own free port and database, next to `pnpm dev`. Give them to UI reviewers so they see the screens instead of only reading code. `/lists/:first` is the demo's first list. `--scene <name>` plays a scene from `e2e/scenes.ts` instead, for a state a path can't reach (your own trip, a housemate's change arriving): add one there for what your change shows. `--readme` retakes the README's screenshots in `docs/screenshots/`; `--offline` captures the pages offline, with the offline row showing; `--base-url http://localhost:5173` captures a running `pnpm dev`; `--focus-rings` saves nothing and fails if a container clips a focus ring, and `--tap-targets` if a tap can't reach a control across 44px, on every page and scene (CI runs both). Use it rather than writing your own Playwright script
- `pnpm icons`: redraws favicon.svg, the PWA icons and the push badge in `apps/web/public`, and the Android app's icons in `apps/mobile/assets`, from `LogoMark`, after changing the mark or its slab colours
- `pnpm format`: formats the repo with oxfmt (`pnpm format:check` is what `pnpm check` runs)
- `pnpm knip`: dead-code and unused dependency check (also run by `pnpm check`)
- `pnpm db:generate --name <what_changed>` then `pnpm db:migrate`: after changing a `*.table.ts`
- `pnpm auth:generate`: after changing Better Auth's config; rewrites `auth.table.ts`

## Cloud sessions

The cloud environment's setup script installs Node 26, pnpm and Postgres (without Docker, so skip `pnpm db:up`) and writes `apps/api/.env` with `DEMO_MODE=true`. The SessionStart hook (`.claude/hooks/session-start.sh`) puts Node 26 on `PATH`, sets `CHROMIUM_PATH` for the browser tests and `pnpm screenshots`, and starts Postgres if it isn't running. Docker isn't there, so `pnpm test:e2e` can't run. In development a demo isn't limited per address, so start as many as checking a change needs

## Layout

- `apps/api/src/features/<noun>/`: routes, service, repo, table, schema, errors, tests
- `apps/api/src/app.ts`: every router is mounted here, and nowhere else
- `apps/api/src/db/schema.ts`: re-exports every `*.table.ts`, listed by hand
- `apps/api/src/lib/`: infrastructure that knows no feature. No business logic
- `apps/api/test/`: shared test setup only (`harness.ts`, `global-setup.ts`)
- `packages/core/src/features/<noun>/`: what every app shares: api, queries, changes, commands, hooks and rules. No components, DOM or Node ([ADR 0010](docs/adr/0010-apps-share-a-core-behind-a-platform.md))
- `packages/core/src/lib/`: shared infrastructure: `offline-changes.ts`, `offline-cache.ts`, `live-updates.ts`, `api.ts` (the typed RPC client; every API call goes through it) and `platform.ts` (what each app supplies: storage, photos, toasts, network)
- `apps/mobile/src/`: the Android app. `app/` holds thin expo-router screens, `opening/` what opens first, `features/<noun>/` and `components/` as in the web app, and `lib/start-phone.ts` wires in the phone ([ARCHITECTURE.md](ARCHITECTURE.md#android-appsmobilesrc)). Building it is in [docs/development.md](docs/development.md#android-app)
- `apps/web/src/features/<noun>/`: the feature's components, and hooks or helpers only a browser needs
- `apps/web/src/lib/browser-platform.ts`: the web app's `Platform`, installed in `App.tsx`. The Android app's is `apps/mobile/src/lib/phone-platform.ts`
- `apps/web/src/routes/`: thin TanStack file routes that compose feature components
- `apps/web/src/components/ui/`: shadcn primitives; never import a feature
- `apps/web/src/components/icons.ts`: every icon the app uses; import icons from here, never from `@phosphor-icons/react`

## Features

Folder names match in every package and follow the API path (`/api/<feature>`). The web app's URLs are older than some of the names: `/lists` is shopping, `/personal` is todos, `/household/info` is house-info, `/household`, `/invite`, `/onboarding` and `/join` are households, and `/dashboard` only redirects to `/lists`.

- auth: Google sign-in through Better Auth, sign-out, account deletion
- households: create, join with an invite code, members, leave
- shopping: shared lists and items with categories, quick add (reads "2 milk" as milk, 2, and catches items already on the list), editing items, a photo on an item (kept on the phone for offline, `item-photos.ts` in the API and core), offline ticks, trips several members can be on with where each was last seen (`last-seen.ts`), "buy again" suggestions
- chores: shared chores with repeat rules, marking done, skipping a time or putting it off to tomorrow, history
- away: time away. A member plans days away for everyone going; chores that wait for them are held (the API sends the day home as the due date, `heldDueOn` in `chore-schedule.ts`), and they get no reminders. On `/household/away`, with a banner on Chores
- meals: the household's lunch for each day of the week, with a cook, ingredients and a note or link; Send to list puts ingredients on a shopping list (composed in `routes/_household/meals/`), and "Cook again" offers meals cooked before
- todos: private to-dos, once or repeating by the chores' rules, can be moved to chores
- house-info: House info, the household's practical facts (Wi-Fi with a QR code, codes, contacts, notes), on `/household/info`. Lines can be shown as dots until their eye is tapped, and after someone leaves it lists the hidden entries they knew
- reminders: push reminders for chores (API scheduler and device settings)
- demo: try the app without signing in (`DEMO_MODE`). Each visitor gets an anonymous account and a sealed, seeded household with two made-up housemates, deleted after a day; a button has a housemate tick something off
- What's new (web only, `lib/whats-new.ts`, `/household/whats-new`): hand-written notes about changes people can see, one toast per device after it switches to a new version that has them, and "Check for a new version". Switching itself is silent (`components/NewVersionSwitch.tsx`)
- live (API only): server-sent change notifications. The app side is `packages/core/src/lib/live-updates.ts`, which every feature may use
- viewer (API only): `GET /api/viewer`, who is signed in and their household, and account deletion. The app side is `packages/core/src/features/auth/auth.api.ts`

## Conventions

- API files: `<feature>.<role>.ts`. Roles: `routes`, `service`, `repo`, `table`, `schema` (zod contract: request input and response shapes), `errors`, `middleware`, `scheduler`, `test`
- Core files: `<feature>.<role>.ts`. Roles: `api` (RPC calls), `queries` (query keys and queryOptions), `changes` (writes, declared with `defineChange` from `lib/offline-changes.ts`), `hooks`, `test`. The web app has only `hooks` and `test`: the other roles in `apps/web` fail `pnpm check`
- New client logic goes in `packages/core` unless it needs the DOM. What a device does differently (storage, ids, toasts, network) is asked of `platform()`, inside a function, never while a module loads
- Domain logic that isn't a role gets a descriptive name: `invite-code.ts`, `chore-schedule.ts`
- Each area has a `<singular>-commands.ts` (`shopping-commands.ts`, `chore-commands.ts`, `meal-commands.ts`, `todo-commands.ts`): plain functions taking the `QueryClient` that decide what each thing a person does sends and what its toast says, and run the changes. Hooks only hand it the client; components never import it at runtime (lint enforces it)
- A rule the API and the apps need lives once in the API and core or the web app imports it through an export in `apps/api/package.json` (`chore-schedule.ts` as `@taskhold/api/chore-schedule`). Such a file imports types only
- A file name is used once per app for one thing: don't reuse a name from the other app for something unrelated
- Tests sit next to their source as `*.test.ts`
- Services never touch HTTP objects
- Errors: throw an `AppError` from the feature's `*.errors.ts`
- Layer, layout and naming rules are lint errors and repo invariants (`pnpm check`); their messages say what to do. See [ARCHITECTURE.md](ARCHITECTURE.md#enforced-by-lint-and-repo-invariants)
- Imports: `@/` means the app's own `src` (`apps/web/src`, `apps/mobile/src`). It's the only alias; the API and core use relative imports. The web app imports core by file, `@taskhold/core/features/chores/chores.queries.ts`, and a feature only its own folder there

## Do not edit

- `apps/mobile/android/`: generated by `expo prebuild` from `app.config.ts`, and not committed
- `apps/web/src/routeTree.gen.ts`: generated by the TanStack Router plugin
- `apps/api/drizzle/*`: migrations; generate them with `pnpm db:generate`
- `apps/api/src/features/auth/auth.table.ts`: generated with `pnpm auth:generate`
- `apps/web/src/components/ui/*`: from the shadcn CLI; extend with variants, keep the files diffable

## Gotchas and invariants

- **Older apps:** installed apps keep running the previous build against the new API, and changes made offline wait on phones in their old shape. Design any change to what the API sends or accepts, or to a `defineChange`, for both: see [CODING_STANDARDS.md](CODING_STANDARDS.md#older-apps)
- **React Compiler is enabled** (`babel-plugin-react-compiler` in `apps/web`): skip manual `useMemo`/`useCallback` for ordinary renders; use them only when referential stability is needed at an effect or non-React boundary
- **React versions:** `react` is pinned to the exact version React Native was built with, in every package. Upgrade it together with `apps/mobile` (`pnpm exec expo install --check` there)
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
7. Live updates, for data other people or devices see: add the topic to `apps/api/src/features/live/live-topics.ts` and announce each write: data a household shares is written through `householdsService.householdWrites(topic)` with `scope.changed()` (it holds the household and announces on commit), anything else calls `announce()` from the service. `pnpm check` then fails until the next two steps are done
8. Core (`packages/core/src/features/<noun>/`): `<noun>.api.ts`, `<noun>.queries.ts`, `<noun>.changes.ts`, `<singular>-commands.ts` (tested with a real `QueryClient`), `<noun>.hooks.ts`. Then the web app's components. Add the area to `AREAS` and `AREA_NAMES` in core's `lib/offline-changes.ts`, register its changes in `registerAllChanges` in `router.tsx`, and add its `components/*.tsx` glob to the area-components override in `.oxlintrc.json`
9. Route file under `routes/`, area colour tokens in `styles/globals.css` and `lib/theme.ts`, a nav entry in `components/layout/HouseholdShell.tsx`, and the area's dock add control in `routes/_household.tsx`
10. Add the feature to the Features list above, then run `pnpm check` and `pnpm test <noun>`
