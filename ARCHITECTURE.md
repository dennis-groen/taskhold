# Architecture

The API (`apps/api`), the web app (`apps/web`), the Android app (`apps/mobile`) and the code every app shares (`packages/core`) are organized by feature (vertical slices). A feature folder holds everything for one area of the product, so adding or changing a feature mostly touches one folder in each. Lint rules keep the layers from reaching into each other.

## API (`apps/api/src`)

```
index.ts                  starts the HTTP server, shuts down cleanly on SIGTERM/SIGINT
server.ts                 the API plus, in production (WEB_ROOT), the web app's build on one origin
app.ts                    composes the API: middleware, error handler, one router per feature
rpc-client.ts             typed RPC client for the web app (@taskhold/api/client)
env.ts                    environment, validated with zod at startup
db/                       Postgres pool and transaction() (db.ts), column types, migrations at start,
                          schema.ts (re-exports every feature's *.table.ts)
lib/                      infrastructure that knows no feature, shared by all of them
features/<name>/          one folder per feature; AGENTS.md lists them. For example:
  households/
    households.routes.ts      HTTP: routes, input validation, status codes
    households.service.ts     business rules: who may create, join, see what
    households.repo.ts        data access: the only file that queries household tables
    households.table.ts       Drizzle tables
    households.schema.ts      the contract: zod schemas for request input and the shapes returned to clients
    households.errors.ts      the feature's AppErrors
    households.test.ts        integration tests for the feature's routes
    invite-code.ts            domain logic that isn't a role, named for what it does
```

Files worth knowing that their names don't give away:

- `features/auth/auth.ts` is the Better Auth instance; `auth.middleware.ts` has `requireAuth` and `protectedRouter()`.
- `features/live/live-changes.ts` has `announce()`, which services call after a write (chores and shopping through `householdWrites` instead, which lint enforces), and the Postgres LISTEN/NOTIFY feed behind `/api/live`. `live-topics.ts` lists what a live update can be about.
- `features/reminders/reminders.scheduler.ts` sends due reminders through `lib/push.ts`. What a person's daily reminder lists, and whether it goes out at all (away, theirs or nobody's, due on their own date), is `features/reminders/reminder-picks.ts`'s (`pickDailyReminder`), a plain function over what the service has read.

### Layers

Requests flow `routes → service → repo → database`, never backwards.

| Layer          | Does                                                                                     | Doesn't                                     |
| -------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------- |
| `*.routes.ts`  | Validates input with `validate()`, reads the user, picks status codes                    | Touch the database or decide business rules |
| `*.service.ts` | Enforces business rules, groups repo calls with `transaction()`, throws `AppError`       | Build queries or know about HTTP            |
| `*.repo.ts`    | Runs Drizzle queries, returns plain records, takes an optional executor for transactions | Call services or decide what's allowed      |

- Services throw `AppError(kind, code, message)`. `lib/error-handler.ts` maps the `kind` to a status code and responds with `{ error: { code, message } }`.
- Every request is logged as one wide event (`lib/request-logger.ts`). Services add what they know about the request with `annotate(group, fields)` from `lib/wide-event.ts`, using ids and counts, never names, codes or other user content. Don't log separate lines during a request: add to its event instead.
- A rule the web app needs too (what marking a chore done or skipping it does to its due date) lives once in the API and is exported for the web app in `package.json`, like the RPC client: `features/chores/chore-schedule.ts` is `@taskhold/api/chore-schedule`. The web app bundles that file, so it may import types only (lint enforces it), and it stays free of HTTP and the database: the service applies its answers inside its transaction. What a tick, skip, put-off or Undo does to a chore once it arrives, late ones included, builds on it in `features/chores/chore-moves.ts` (`@taskhold/api/chore-moves`): the chores service turns a chore as it reads it into that module's `ChoreState` and the answer into writes, and the web app's `chore-actions.ts` turns a `Chore` into the same state, passing what it can't know (the day of the newest tick or skip it showed, the date that moved from) as absent. What a tick, skip, Undo or edit does to a to-do builds on it in `features/todos/todo-moves.ts` (`@taskhold/api/todo-moves`), pure functions over one Temporal-typed shape: the todos service turns a record into that shape and the result back into columns, and the web app's `todo-actions.ts` does the same for a `Todo`, so what a phone shows before the API answers is what the API answers with. Time away holds a chore's due date without moving it ([ADR 0007](docs/adr/0007-away-holds-chores-without-moving-due-dates.md)), so every read of a chore as the API sends it goes through `features/chores/shown-chores.ts` (`readChores`, `readChore`). It reads the chores, their newest history entries, and the household's trips and members on one executor, and holds each chore with `heldDueOn`. It keeps both the stored schedule (for Clear done and Undo) and the shown one (for the response, marking done, skipping and reminders). It's part of the chores service, so lint lets it read through the chores repo but not write or announce. `features/shopping/bought-items.ts` is part of the shopping service the same way: it holds Buy again's rules (what ticking, unticking and editing an item does to its purchase, and the household's bought items with their pairs), runs on the transaction the service passes, and leaves announcing to the service's `scope.changed()`. `features/shopping/shopping-trips.ts` is too, for a shopping trip: starting, joining and leaving one run on the service's transaction and give back who to tell, which the service sends after commit, and it is the only caller of `shopping-trips.repo.ts` (lint enforces it for the shopping service). What chore a to-do becomes when it moves to Chores (`@taskhold/api/chore-from-todo`: the length of a chore's name, which notes it keeps, when the move is refused because the shared notes changed, and what the move loses; `todos.service.ts` creates the chore from the answer, and the web app's `todo-commands.ts` picks its offline change from it while `todo-sheet.ts` and the toast word what is lost), how a House info entry reads as plain lines (`@taskhold/api/entry-lines`, so an entry added offline shows as the API will send it), the invite code's alphabet and length (`@taskhold/api/invite-code`), the live topics (`@taskhold/api/live-topics`), item photos' size cap and how long one taken off its item is kept for Undo (`@taskhold/api/photo-limits`) and what the daily reminder says (`@taskhold/api/reminder-summary`, which the Notifications page previews) and what leaving a shopping trip or clearing its list's ticked items does to the trip (`@taskhold/api/trip-leaving`: `leave()` in `shopping-trips.ts` does the writes for its answer, and the web app's `features/shopping/clear-ticked.ts` shows and words the same answer) and the rules on time away's days (`@taskhold/api/trip-days`: what coming home early does to a trip and which trips clash, which `away.service.ts` carries out, the web app's `features/away/away.changes.ts` shows before the API answers and `features/away/trip-rules.ts` checks in the sheet, both turning a `Trip` into the module's with `toTripDays`) and what planning, putting back or moving a day's lunch does (`@taskhold/api/week-plan`: which meal a planned day points at, whether a plan may take the day, and the swap a move makes, over the candidates each caller found; `meals.service.ts` turns the answer into writes, and the web app's `meals.changes.ts` and `meal-commands.ts` into cache edits and toasts) are shared the same way.
- A feature may call another feature's service, never its repo or routes. Services also call `announce()` from `live/live-changes.ts`. `viewer` uses `auth` and `households` this way, `chores`, `shopping`, `house-info` and `meals` write through `householdsService.householdWrites()`, which runs the write for a member only, in one transaction that holds the household so nobody leaves meanwhile, and announces it on commit. Reads ask `householdsService.getMembershipOf()`. `todos` moves a to-do to chores inside `choresService.writeChores()` with `choresService.createChoreIn()`.
- Data that belongs to a household is always queried with the household id in the `WHERE` clause, so an id from another household reads as missing (404) and never leaks.
- Table files may import other features' tables, because foreign keys cross features.
- The one repo that writes other features' tables is `demo.repo.ts`: it seeds a demo household with backdated history (which no service would accept) and deletes a whole demo when it ends. What a visitor does inside the demo goes through the usual services. It stores House info through `house-info/sealed-fields.ts`, like `house-info.repo.ts`, so the seeded entries are encrypted too. It stores House info through `house-info/sealed-fields.ts`, like `house-info.repo.ts`, so the seeded entries are encrypted too.
- Each feature mounts under its own path in `app.ts`. A feature that needs a signed-in user builds its router with `protectedRouter()`, so every route in it returns 401 without a session and 403 for a state-changing request from another origin (`lib/same-origin.ts`).
- When a rule depends on other rows (the last member leaving deletes the household, the owner leaving hands over ownership), the service locks the parent row first (`householdsRepo.lockHousehold`) and re-reads under the lock. Concurrent requests then run one after another instead of acting on stale reads. For a member's own household this lives once, in `holdMembershipOf` in `households.service.ts`: it holds the household the member is in (`householdsRepo.holdHouseholdOf`: shared for feature writes, for update for changes to who is in it), then reads the membership, refuses if it isn't in the held household, and checks the owner. The locking statement finds the household from a membership that can be stale after a wait, so the read after it is what decides. Every way someone goes out of a household (leaving, removal, account deletion) goes through `takeOut` there.
- DB-specific error handling stays in the repo: it turns a constraint conflict into a plain result (`null` or `false`) that the service can act on, using `onConflictDoNothing`, or a savepoint plus `db/pg-errors.ts` where an insert can't skip conflicts.
- A create with an id the app chose goes through `createOnce` in `lib/create-once.ts`: the service supplies the feature's find, check (the ceiling and anything else only a new row must pass), insert and taken error, and `createOnce` holds the order: a retry answers with the row that got in without being checked again, a retry that raced its twin answers the same, and an id that isn't the caller's is taken (409). The service keeps its transaction and announces only when `created`.

### Tests

Tests sit next to the code they cover, in the feature that owns the route: `features/<name>/<name>.test.ts`, `lib/connection.test.ts`, `server.test.ts`. `pnpm test <name>` runs one feature's tests in every package. API tests are integration tests against a real database; the shared setup lives in `apps/api/test/`: `global-setup.ts` prepares the test database, and `harness.ts` provides:

- `signUp()`: a user with a real session;
- `householdWith()`: a household with the given users in it;
- `json()` and `errorCode()`: they assert the status and return the typed body or the error code.

Each test makes its own users and households, so tests don't depend on each other or on order. Web unit tests sit next to the code they test too.

### Adding an API feature

1. Create `features/<name>/` with the files from the list above that it needs, starting from the contract (`<name>.schema.ts`).
2. Re-export its `<name>.table.ts` from `db/schema.ts`, then run `pnpm db:generate` and `pnpm db:migrate`.
3. Mount its router in `app.ts` with `.route("/<name>", <name>Routes)`. The web app's RPC client picks it up from the types.
4. In the service, `annotate("<name>", { ... })` the ids and counts someone debugging a request would want.
5. Add `features/<name>/<name>.test.ts`, including a test that another household (or another person, for private data) gets a 404 for every route.

## Core (`packages/core/src`)

What an app does apart from drawing it: requests, queries, offline changes, commands, hooks and rules. The web app and the Android app both run on it. Why it's split here is in [ADR 0010](docs/adr/0010-apps-share-a-core-behind-a-platform.md).

```
features/<name>/          one folder per feature, flat, .ts only. For example:
  chores/
    chores.api.ts         RPC calls and their response types
    chores.queries.ts     React Query keys and queryOptions (loaders and components share them)
    chores.changes.ts     the writes: marking done, putting off, and taking either back
    chores.hooks.ts       what components use: the data plus the changes people make to it
    chore-commands.ts     what each thing people do sends and says (guards, diffs, ids, toasts)
    chore-dates.ts        domain logic that isn't a role, named for what it does
lib/                      shared, and usable by every feature; every API call goes through api.ts
  platform.ts             what the device does, supplied by each app
  memory-platform.ts      the same in memory, for tests
runtime.d.ts              the few globals browsers and React Native both have
```

- **Apps import files, not a barrel:** `@taskhold/core/features/chores/chores.queries.ts`. There's no build step; each app's bundler compiles the source.
- **Everything a device does differently goes through `Platform`** (`lib/platform.ts`): requests, the live stream, ids, storage, photos, toasts, closing notifications. An app calls `installPlatform()` once before it opens (`App.tsx`, with `lib/browser-platform.ts`; on Android `lib/start-phone.ts`, with `lib/phone-platform.ts`), and core asks `platform()` when it needs something. No module asks while it loads, and a test loads every module without a platform to prove it.
- **Core can't use the DOM or Node by accident.** It typechecks without either's types, so `document` or `localStorage` is a type error as well as a lint error. `runtime.d.ts` declares what both runtimes have; add to it only what React Native has too.
- Whether the app is in view comes from React Query's `focusManager`, and whether there's a connection from its `onlineManager`. What only a page does, such as saving the offline copy as it closes and noticing another tab signing out, is the web app's (`apps/web/src/lib/follow-offline-cache.ts`).

## Web (`apps/web/src`)

```
routes/                   TanStack file routes: URL, guards, loaders, search params, layout (thin)
features/<name>/          one folder per feature. For example:
  chores/
    components/           every .tsx: rows, forms, sheets, buttons and pages
  shopping/
    category-icons.ts     hooks and helpers only this app needs, at the feature's root
components/               shared: shadcn ui/ (extended with taskhold variants, see apps/web/DESIGN.md), layout/
                          (the shells with nav, headings, groups), and small app-wide pieces
lib/                      shared, and usable by every feature; what the browser does for core is browser-*.ts
```

- Server data that changes while a page is open (shopping lists, chores, to-dos) goes through React Query. Loaders call `context.queryClient.ensureQueryData(...)` with the feature's `queryOptions`, and components read the same query with `useSuspenseQuery`. Simpler, load-once data (the household) still comes straight from route loaders.
- Writes to an area's data are **changes** (see [GLOSSARY.md](GLOSSARY.md)), declared in core's `<feature>.changes.ts` with `defineChange` from `lib/offline-changes.ts`. A change says what it sends, which query it shows in, and what that query looks like afterwards (`apply`), or, when only the API knows, how its answer goes in (`settle`). The module does the rest: shows it straight away, waits for a connection, survives a restart, rolls back with a `changeFailed` notice, and refetches the area after its last pending change, so an early response can't undo a later one. A change whose result in another area only the API knows (time away holds chores, moving a to-do makes a chore) names those areas in `alsoChanges`, and they're refetched too, each after its own last pending change, on every path that runs it: commands, Undo and a restart.
- Each area's changes are registered once in `router.tsx` with `registerAllChanges`, so changes saved on the device can resume after a restart. It takes one entry per area, so a new area can't be left out. The areas (`AREAS` in core's `lib/offline-changes.ts`) are checked against the API's live topics, and what's saved on the device and which live messages the app accepts are built from those two lists. A change's key (`[area, "change", name]`) and the shape of its variables are saved with it, so renaming one strands changes still waiting on people's phones.
- Undo comes with the change: declare which change takes it back and with what (`undo`), and pass an `UndoOffer` when running it to show the notice. The exceptions are deleting chores and to-dos and moving a to-do to Chores, which wait for the Undo toast to close before the change runs (`lib/undo-hold.ts`), so neither is saved until then ([ADR 0001](docs/adr/0001-chore-deletes-wait-for-the-undo-window.md)). Changes marked `ordered` run one after another within their area, so an undo can't reach the API before what it undoes; a change and its undo must both be ordered.
- Putting things on a shopping list is the other exception. One tap there can add an item, untick it or change its amount, and Add all does several at once with a single Undo, so a change's own `undo` doesn't fit. `features/shopping/list-entry.ts` runs those changes with `runChange` on the query client, takes them back with the opposite changes (leaving whatever a housemate changed since), and leaves showing the Undo to its caller. It also remembers a visit's open clash card, judged on the item as it is now, so the dock only draws `clash()`. Shopping's components reach it through `useListEntry`, and hooks follow a visit through `listVisit`. The Buy again sheet is built the same way: `features/shopping/buy-again-sheet.ts` is one opening of the sheet, which puts things on the list through list-entry and runs its own two changes (an amount step, forgetting a hidden past buy) with `runChange`, so it can be tested without React. Its component reaches it through `useBuyAgainSheet`. The Buy again chips on a list (over the dock's field, on an empty list's launchpad and on the overview) are too: `features/shopping/buy-again-chips.ts` decides which chips show with what amount and what a tap or "Add these N" does, and components reach it through `useBuyAgainChips`.
- Each area's everyday writes (ticking, editing, deleting, clearing, marking done, moving a to-do to chores) are decided in one plain module per area: `shopping-commands.ts`, `chore-commands.ts`, `todo-commands.ts`. Given the query client (and the viewer or members where it needs them), each verb reads the cache, does nothing when there's nothing to act on, sends only the fields an edit changed, picks the toast's words and runs the change with `startChange` (or `runChange` when something has to follow the API). They're tested with a real `QueryClient` and mocked `*.api.ts` and `feedback.ts`, so the words people see are tested too. The hooks only hand them the query client.
- Reminders isn't an area, but this device's notifications are decided the same way, in `features/reminders/device-notifications.ts`: its state (unsupported, needs install, blocked, off, on), what the first tap on the switch does, turning on and off, and the reminder settings' writes and their words. Browser push sits behind the `PushDevice` interface in `features/reminders/browser-push-device.ts` (`browserPushDevice`; what signing out uses too is in `lib/push-device.ts`), so the tests use a fake device, a real `QueryClient` and a mocked `reminders.api.ts`. `reminders.hooks.ts` hands it the browser's device and the client.
- Components run changes through their feature's hooks. Lint stops features importing `useMutation` or `mutationOptions`. A form checks what it can before running a change, then closes straight away, offline too; a failure the API reports rolls back with the change's notice. Don't make a form wait for the API's answer (`runChange`'s promise): without a connection it would wait until there is one.
- Every write to an area's data is a change. When the screen needs something only the API would give, such as a new list's id to open it, the app chooses it and sends it with the change (`POST /api/shopping/lists` takes the app's id). Writes outside the areas (households, account, reminder settings) call their feature's `*.api.ts` and need a connection.
- Route files stay thin. They decide when a page shows and what data it gets, then render a page from a feature. Pages read route data with `getRouteApi("/path")`.
- Features don't import each other. When a screen needs two features, its route composes them. For example, `routes/_household.tsx` puts the shopping feature's dock field, or the add trigger on Chores and To-dos, into the shared household shell, and `routes/_household/household/index.tsx` passes the reminders feature's Notifications row into the household page.
- Inside a feature, imports are relative. Every `.tsx` is in `components/` and every `.ts` at the feature's root, so a file's path follows from its name; nothing else nests.
- Shared code (`components/`, `lib/`) never imports a feature or a route.
- The first load is kept small, and `test/bundle-size.test.ts` holds it to budgets (`lint/bundle-size-allowlist.json`, shrink-only). The entry, `main.tsx`, is little more than React DOM and the error queue: it loads `App.tsx` with a dynamic import, and `apps/web/app-chunks.ts` puts the app's chunk and stylesheet in `index.html` so they arrive alongside it. Sentry (`sentry.ts`) loads after the first paint or at the first error, whichever comes first; errors before then are queued (`instrument.ts`), and Replay loads only for a session sampled for it. Sonner loads with the Toaster. `apps/web/offline-files.ts` decides which files the service worker precaches and which it keeps only once fetched. The build also leaves out the icon weights nothing draws (`apps/web/icon-weights.ts`) and the fallbacks Tailwind writes for browsers without `color-mix()`, which the build isn't for (`apps/web/color-mix-fallbacks.ts`).

## Android (`apps/mobile/src`)

An Expo app that draws its own screens over the same core. So far it signs in, or starts a demo, and shows the shopping lists, which can be ticked offline and follow housemates live. The rest is still only in the web app.

```
app/                      expo-router screens: a route's params and what it composes (thin)
opening/                  what opens first: unreachable, signed out, no household yet, or home
features/<name>/          components/ (.tsx), and .ts only a phone needs, such as google-account.ts
components/               shared pieces: buttons, headers, icons, the toast and the connection row
lib/                      what the phone does for core
  start-phone.ts          the one file that wires in the phone's own modules, before anything opens
  phone-platform.ts       Platform for a phone: requests with the session, storage, ids, toasts
  phone-live-stream.ts    live updates over a streamed fetch, closed while the app is in the background
  follow-phone.ts         tells React Query about the connection and whether the app is in front
  colours.ts              the web app's colour tokens, kept equal by a test
```

- **Opening:** `opening/open-app.ts` asks core who is signed in and opens the household, from the phone's copy when there's no connection. `Opening.tsx` draws what it found, and looks again when the connection or the app comes back. Everything below it can count on a household (`useHome()`).
- **The session** is a cookie the app keeps itself, encrypted ([ADR 0011](docs/adr/0011-the-android-app-keeps-its-own-session.md)).
- **Leaving the front** saves the offline copy at once, because Android may close the app there without saying so.
- **Every change is registered,** also of areas the app has no screens for yet, so the shared list of areas stays whole.
- `android/` is generated by `expo prebuild` from `app.config.ts` and isn't committed. Change the config, not the folder.

## Dates and times

Every package uses the [Temporal API](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Temporal), not `Date`.

- **API:** Node 26 has `Temporal` built in. `db/columns.ts` defines two column types:
  - `instant()` reads a `timestamp` column as a `Temporal.Instant`, in UTC;
  - `plainDate()` reads a `date` column as a `Temporal.PlainDate`.

  Table files use them instead of `timestamp()` and `date()`, with `.default(now)` instead of `.defaultNow()`. Both produce the same SQL as before. Timestamps are stored in UTC, and `now()` defaults assume the database's time zone is UTC, as it is in `compose.yaml`.

- **Better Auth's tables** (`auth.table.ts`, generated) keep `Date`, because Better Auth reads and writes those columns itself.
- **Responses:** Temporal values become ISO strings in JSON: instants like `2026-11-01T13:42:14.4528Z`, dates like `2026-11-01`. The web app's RPC types see them as strings.
- **Web:** `main.tsx` loads `temporal-polyfill/global` with a dynamic import only in browsers without `Temporal` (Safari, and older Chrome and Firefox), and waits for it before it loads the app (`App.tsx`, and with it the router). Everything the app imports can use `Temporal` at module top level; `main.tsx` and what it imports statically (`instrument.ts`) can't.
- **Android:** the phone's JavaScript engine has no `Temporal`, so `index.ts` loads `temporal-polyfill/global` first. `lib/fill-engine-gaps.ts` adds what else core needs and the engine lacks (`toSorted`). The tests run in Node with what it lacks taken out (`apps/mobile/test/hermes.ts`): add to that list when a phone turns out to miss something.
- **Comparing timestamps:** use `Temporal.Instant.compare`, not string comparison. ISO strings vary in precision (`…:00Z` vs `…:00.5Z`).
- **Not converted:** `performance.now()` stays for measuring request durations, because it's monotonic and not a date. pino's log timestamps come from pino itself.

## Enforced by lint and repo invariants

`.oxlintrc.json` turns these rules into lint errors, and `test/repo-invariants.test.ts` plus `knip` catch cross-package drift and dead code, so `pnpm check` fails when a file reaches across a boundary:

- API routes and middleware can't import a repo, a table, the database client or `drizzle-orm`.
- API services can't build queries (no `drizzle-orm`, no `db`), can't import routes/middleware, and can't import another feature's repo or routes. Routes can't import another feature's routes.
- API domain helpers and other non-role feature files can't import `drizzle-orm`, repos, runtime tables, `db`, or the HTTP layer. Tables and schemas can't import `db`, repos, services or routes.
- API repo files can't import services or routes. `lib/` and `env.ts` can't import features.
- The files core and the web app bundle from the API (`chore-from-todo.ts`, `chore-moves.ts`, `chore-schedule.ts`, `entry-lines.ts`, `invite-code.ts`, `live-topics.ts`, `meal-name.ts`, `photo-limits.ts`, `reminder-summary.ts`, `todo-moves.ts`, `trip-days.ts`, `trip-leaving.ts`, `week-plan.ts`) import types only, except that `chore-moves.ts` and `todo-moves.ts` may import `chore-schedule.ts`, itself bundled.
- No import cycles, in any package.
- Core can't use a browser's or Node's globals, or import react-dom, sonner, icons, the router, Node or an app. Its `lib/` can't import features, its features can't import each other and stay flat, and it holds no `.tsx`. `test/core-package.test.ts` lists its dependencies exactly, so a new one is a deliberate choice, and keeps the versions it shares with each app the same.
- Requests, queries, changes and commands live only in core: a `*.api.ts`, `*.queries.ts`, `*.changes.ts` or `*-commands.ts` in an app fails.
- A web or Android feature can import only its own folder of core's features (`local/own-feature`), so features don't reach each other through the shared package.
- Web shared code can't import features (core's included), routes or the router. Features can't import routes, the router or other features, keep `.ts` files at the feature's root and `.tsx` components directly in `components/`, and can't add other subfolders.
- Android code asks `platform()` for what the phone does: only `lib/start-phone.ts` imports the phone's own modules (`expo-sqlite`, `expo-secure-store`, `expo-network`, `expo-crypto`) or uses `fetch`, and only `features/auth/google-account.ts` imports Google's sign-in. Its `components/` and `lib/` can't import features, screens or `opening/`; its features can't import each other, screens or `opening/`.
- `Intl.ListFormat` is disallowed in core and the Android app, because phones may not have it: use `andList` (`lib/and-list.ts`).
- `test/contrast.test.ts` keeps the Android app's colours equal to the web app's tokens, and `test/phone-bundle.test.ts` bundles the app for Android's engine, which catches imports that typecheck and pass in Jest but that Metro can't find.
- Features, in core and both apps, don't import `useMutation` or `mutationOptions`: writes are changes (`lib/offline-changes.ts`). Feature components run changes through their feature's `*.hooks.ts` (no direct `runChange`, `startChange`, `useWaitingVars`, or runtime `*.changes.ts` or `*-commands.ts` imports). Components of the areas (shopping, chores, to-dos) import only types from their feature's `*.api.ts`.
- Web code imports icons from `components/icons.ts`, never from `@phosphor-icons/react`, so the icon library can be swapped in one file. Only `icons.ts` and the shadcn files in `components/ui/` import the library.
- Global APIs have one owner: `Date` is disallowed everywhere except generated `auth.table.ts` (use `Temporal`, and `performance.now()` for durations); `localStorage` is only touched in `apps/web/src/lib/browser-storage.ts`; `process.env` is only read in `apps/api/src/env.ts`; `console` is disallowed in `apps/api/src/` (use `logger` / `annotate()`).
- Strict type and async safety: no `any`, no non-null assertions (`!`), no unchecked `any` flow (`no-unsafe-*`), exhaustive `switch` over unions (`switch-exhaustiveness-check`), no floating/misused promises, and throw real `Error` instances (`only-throw-error`, lifted in `apps/web/src/routes/**` for TanStack Router `redirect()`).
- Escape hatches are gated: `reportUnusedDisableDirectives` is an error, a disable directive must name its rule, and every comment, lint-disable and TS-suppression directives included, must contain an external URL (`scripts/check-comments.ts`, the first step of `pnpm lint`; see [CODING_STANDARDS.md](CODING_STANDARDS.md#comments)).
- Frontend state ceiling (`local/frontend-state`): core, web and Android files outside `components/ui/` and tests are capped at 4 `useState` calls and 1 `useEffect`/`useLayoutEffect` calling a local `useState` setter, so UI state decisions live in plain tested modules instead of tangled hooks. Hooks and components (`*.tsx`, `use-*.ts`, `*.hooks.ts`) may also keep at most 1 carried variable (a `let` that a function inside its scope changes, such as an effect's `cancelled` flag), and none at module level. Pre-existing exceptions are listed in `lint/frontend-state-allowlist.json`, which is shrink-only (lowering a file's count requires lowering or removing its cap).
- No fixed waits in tests (`local/no-fixed-wait`): a test waits for what it's about, never for a set time ([docs/TESTING_STANDARDS.md](docs/TESTING_STANDARDS.md#wait-for-the-thing-not-for-a-time)).
- File size ceiling (`test/file-size.test.ts`): source and test files outside generated code and `components/ui/` are capped at ~5,500 tokens (~22 KB). Pre-existing exceptions live in `lint/file-size-allowlist.json`, which is shrink-only (dropping under the ceiling removes the entry, and shrinking by 500+ tokens tightens the cap).
- No function goes over a complexity of 15 (`complexity`, modified variant).
- Default exports are errors everywhere except tool configs (`*.config.ts`) and the Android app's screens (`apps/mobile/src/app/`), which expo-router finds that way.
- `test/repo-invariants.test.ts` keeps files that must agree in step (its test names list each pair), checks that each narrower `.oxlintrc.json` override repeats the broader one's restrictions, and enforces the naming rules: component files named after their export, no index barrels or `utils`/`helpers`/`common` modules, query keys from the feature's key factory.
- `test/lint-rules.test.ts` runs oxlint over a probe file that breaks each rule, so a rule that stops firing fails `pnpm check`. A new rule message needs a probe there.
- `pnpm knip` checks for unused files, exports, types and dependencies across workspaces.
