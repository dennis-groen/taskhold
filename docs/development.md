# Working on taskhold

The typed API client, database migrations, tests, CI and scripts. Setup is in the [README](../README.md#getting-started); [ARCHITECTURE.md](../ARCHITECTURE.md) explains the layers and lint rules.

## API client (Hono RPC)

The web app calls the API through a typed [Hono RPC](https://hono.dev/docs/guides/rpc) client, exported from `apps/api/src/rpc-client.ts` as `@taskhold/api/client`. Each feature wraps its calls in a `<feature>.api.ts` file, with request and response types coming straight from the API routes:

```ts
// packages/core/src/features/households/households.api.ts
export async function createHousehold(name: string): Promise<Household> {
  return (await parseResponse(households.$post({ json: { name } }))).household;
}
```

`packages/core` references the API's build tsconfig (`apps/api/tsconfig.build.json`), so `tsc -b` builds the API's type declarations first and the editor never re-infers the whole API. Errors come back as `{ error: { code, message } }`; `errorMessage()` in `packages/core/src/lib/api.ts` reads the message.

## Database

After changing Better Auth plugins or config, regenerate its schema with `pnpm auth:generate`. After any schema change, create and apply a migration:

```bash
pnpm db:generate --name what_changed
pnpm db:migrate
```

Without `--name`, drizzle-kit picks a random one (`spooky_photon`).

Postgres won't let a value added to an enum (`ALTER TYPE … ADD VALUE`) be used in the same transaction, and pending migrations are applied in one. A check constraint or default that compares a column with the new value fails to migrate; compare it as text instead (`${table.repeatUnit}::text = 'month'`, as `chores.table.ts` does). Postgres can't drop an enum value either, so adding one is a one-way door.

## Tests

`pnpm test` runs every package's tests with [Vitest](https://vitest.dev); `pnpm test <feature>` (e.g. `pnpm test chores`) runs one feature's tests. In one package, `pnpm test:watch` reruns them on every change. Tests sit next to the code they cover (`*.test.ts`).

- **API** (`apps/api/src/**/*.test.ts`, shared setup in `apps/api/test/`): integration tests that call the Hono app in-process through its typed client, so no server has to run.
  - They use their own database, `taskhold_test`, in the same Docker Postgres. It's created and migrated automatically, and emptied at the start of each run, so dev data is never touched. Set `TEST_DATABASE_URL` to use another database, e.g. in CI. Its name must end in `_test`: the tests refuse to run otherwise, because they empty every table.
  - Test users get a real Better Auth session, so every request goes through the same sign-in and same-origin checks as in the app.
  - The tests cover who can see and change what: other households and other people get 404s, the owner-only actions, and the invite-guess limit. They also cover the chore due-date and undo rules, retries with client-chosen ids, and moving a to-do to chores.
- **Web** (`apps/web/src/**/*.test.ts`): unit tests for what only a browser does: toasts, IndexedDB photos, following another tab, version switches.
- **Core** (`packages/core/src/**/*.test.ts`): unit tests for the date helpers, offline changes and the copy kept on the device (`lib/`), each feature's changes (`features/*/*.changes.test.ts`), and shopping's quick-add parsing, categories, sorting and buy-again ranking. The date helpers run twice, on native Temporal and on `temporal-polyfill`, because browsers without Temporal use the polyfill.
- **Android** (`apps/mobile/src/**/*.test.ts(x)`): [Jest](https://jestjs.io) with Expo's preset, since Vitest can't load React Native. The screen tests open the whole app in Node, with a made-up phone and a made-up API behind `Platform` (`apps/mobile/test/`), and tap what a person would.
- **Web browser mode** (`apps/web/src/**/*.browser.test.tsx`): `pnpm test:browser` runs targeted Vitest Browser Mode tests in headless Chromium for DOM-only wiring (focus, ARIA attributes, keyboard events) that Node unit tests can't exercise. See [docs/TESTING_STANDARDS.md](TESTING_STANDARDS.md) for what belongs here.
- **Contract** (`apps/api/src/app.contract.test.ts`, `packages/core/src/offline-changes.contract.test.ts`): what older apps and changes waiting on phones rely on, kept in `contract/`. The core test sends every offline change's example variables through its real `send` and records the requests in `contract/offline-changes.json`; the API test writes every route's request schemas and the response shapes to `contract/api.json`, replays every recorded request (this branch's and main's) against the API, and fails on a change that would break an older app (`lib/contract.ts`) unless `contract/accepted-breaks.json` lists it with a reason and a test. Main's copies come from git: `CONTRACT_BASE`, else the merge base with `origin/main`. `pnpm contract:update` rewrites both files.
- **Properties and mutants** (`chore-schedule.properties.test.ts`): the chore schedule and away-hold rules as [fast-check](https://fast-check.dev) properties, 1,000 made-up cases each from a fixed seed (`FC_RUNS=100000 pnpm test chore-schedule` for more). `late-changes.properties.test.ts` plays sequences from two devices, some arriving late, on a chore and a to-do through the API. `pnpm mutation` runs [Stryker](https://stryker-mutator.io) over those rules and the chore and to-do moves (`chore-moves.ts`, `todo-moves.ts`) with only their own tests (`apps/api/vitest.mutation.config.ts`, `stryker.config.json`) and fails under 98%; the few mutants left alive change nothing a test could see.
- Vitest is installed once, at the workspace root. Only the Android app uses Jest.
- **Browser** (`e2e/`, [Playwright](https://playwright.dev)): one smoke test of the production build in a phone-sized Chromium. It starts a demo, has a housemate tick an item and waits for the change to arrive over live updates, checks the service worker installs, and fails on any console error, so a Content Security Policy violation or a broken bundle shows up before the deploy. It runs against the Docker image rather than the dev server: `pnpm test:e2e` builds the image, starts it on port 3100 on a fresh `taskhold_e2e` database in the Docker Postgres (`e2e/serve-image.sh`), and stops it afterwards. Postgres must be running (`pnpm db:up`), and Playwright's browser installed once (`pnpm exec playwright install chromium`). Set `E2E_BASE_URL` to test an app that's already running instead.
- **Screenshots** (`e2e/screenshots.ts`): `pnpm screenshots` saves every page of a demo household, as a Pixel 7 shows it, in light and dark. It takes about 20 seconds, with no Docker build: it builds the web app into a temp folder, starts the API from source on a free port to serve that build, with a fresh `taskhold_screenshots_<port>` database, and removes both afterwards. So it runs next to `pnpm dev`, and two runs don't collide. Pass paths to take only those (`pnpm screenshots /household/info`) and `--out <folder>` to choose where they go. Each image is as tall as the page, with fixed bars at its foot, and the demo's banner is hidden so the screens look as they do in a real household. It captures pages, not open sheets or other states a tap leads to. `pnpm screenshots --readme` retakes the README's own screenshots (`e2e/readme-screenshots.ts`): phone-height, compressed as WebP, straight into `docs/screenshots/`.

### CI

GitHub Actions (`.github/workflows/ci.yml`) runs on every pull request and every push to `main`, in five jobs side by side. None waits on another, so a run takes as long as the slowest:

- **Format, lint, typecheck, build:** `pnpm check`, then `pnpm db:generate` must produce no new files in `apps/api/drizzle`, so a `*.table.ts` change can't reach production without its migration. When a pull request changes a workflow, actionlint checks the workflows too. There's no `pnpm build` here: the image job builds the app exactly as production does.
- **Tests:** every package's `test:ci` (failing if a package runs none; the repo invariants run in the check job) against Postgres 18, with `TEST_DATABASE_URL` pointing at `taskhold_test` and `CONTRACT_BASE=HEAD^1`, the commit before the merge, for the contract test.
- **Browser tests and focus rings:** the Vitest Browser Mode tests (`test:browser:ci`), then `pnpm screenshots --focus-rings`.
- **Tap targets:** `pnpm screenshots --tap-targets`, every page and every scene in `e2e/scenes`, four demo households at once.
- **Docker image and browser test:** `docker build`, so a mistake in the `Dockerfile`'s copy list or `pnpm deploy` shows up before the merge rather than in Coolify. Then it starts the image on an empty Postgres 18 as production runs it, and runs the Playwright E2E test against it. On `main` it hands the image to the publish job, which pushes it to GHCR, where Coolify pulls it (`Dockerfile.prebuilt`). A failed run uploads the Playwright trace and prints the server's logs.

To save waiting, each job starts Postgres (`.github/ci/postgres.sh`) and the image job starts `docker build` in the background, before Node, pnpm and Chromium are set up (`.github/actions/`); Playwright's Chromium is cached by Playwright version. A pull request that changes only docs (`*.md`, `docs/`, `.claude/`, the agent workflows) skips the last four jobs' work, which GitHub counts as passing; `.github/ci/scope.sh` decides. Pushes to `main` always run everything.

A sixth job, **All checks passed**, waits for the five and fails unless each one passed. It's the only check the `main` ruleset needs to require, so a new job counts without changing the ruleset.

`test/workflows.test.ts` (part of `pnpm check`) keeps that job's list complete. It also fails if a job that runs the repo's code, its packages or Claude could write to the repository, or is given a secret that can push or deploy: what such a job makes is handed to a job of its own, as the publish job and `agent-implement.yml` do.

On a push to `main`, a deploy job runs once all five pass (see [Deploying](operations.md#deploying)), so a red build never reaches production. Actions are pinned to commit SHAs, with a link to the release in a comment; update both together.

## Android app

`apps/mobile` is an [Expo](https://docs.expo.dev) app. Building it needs the Android SDK (`ANDROID_HOME`) and Java 17, and a phone with USB debugging or an emulator. Expo Go can't run it, because Google sign-in is a native module.

```bash
cd apps/mobile
pnpm android                      # builds a debug app, installs it and starts Metro
pnpm start                        # only Metro, once the debug app is installed
```

An APK to keep, which runs without Metro:

```bash
cd apps/mobile
pnpm exec expo prebuild --platform android
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
# android/app/build/outputs/apk/release/app-release.apk
```

Two settings are read when the app is built, from the environment or `apps/mobile/.env.local`:

- `EXPO_PUBLIC_API_URL`: which taskhold to use. `https://taskhold.lunexa.dev` when unset. Android only allows plain `http://` in debug builds (`http://10.0.2.2:3000` is the computer, seen from an emulator), and `BETTER_AUTH_URL` in `apps/api/.env` has to be the same address.
- `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`: the API's `GOOGLE_CLIENT_ID`. Without it the app only offers the demo.

Gradle doesn't notice when only these change, and packs the old JavaScript again. Make it bundle afresh with `./gradlew :app:createBundleReleaseJsAndAssets --rerun assembleRelease -PreactNativeArchitectures=arm64-v8a`.

**Google sign-in** also needs a second OAuth client in the same Google Cloud project, of type Android, with package name `dev.lunexa.taskhold` and the SHA-1 of the key the app is signed with. Nothing from that client goes into the app; Google only checks that it exists. `./gradlew signingReport` in `android/` prints the SHA-1.

**Signing:** without a key of your own, Gradle signs with the debug key from Expo's template, which everyone has. That's fine for trying the app, but make a key for one you keep, because Android only updates an app that's signed with the same key. Keep the key outside the repository and pass it to Gradle:

```bash
./gradlew assembleRelease \
  -Pandroid.injected.signing.store.file="$HOME/taskhold.keystore" \
  -Pandroid.injected.signing.store.password="$STORE_PASSWORD" \
  -Pandroid.injected.signing.key.alias=taskhold \
  -Pandroid.injected.signing.key.password="$KEY_PASSWORD"
```

`pnpm icons` also draws the app's icons (`apps/mobile/assets`).

## Scripts

| Command                | What it does                                                    |
| ---------------------- | --------------------------------------------------------------- |
| `pnpm dev`             | Start the API and web app in watch mode                         |
| `pnpm dev:api`         | Start only the API                                              |
| `pnpm dev:web`         | Start only the frontend                                         |
| `pnpm build`           | Build all apps                                                  |
| `pnpm typecheck`       | Typecheck all apps, tests included                              |
| `pnpm test`            | Run all tests (needs Postgres: `pnpm db:up`)                    |
| `pnpm test:web`        | Run only web tests (fast, no Postgres needed)                   |
| `pnpm test:core`       | Run only the shared package's tests                             |
| `pnpm test:mobile`     | Run only the Android app's tests (fast, no phone needed)        |
| `pnpm test:browser`    | Run web DOM-only tests in headless Chromium                     |
| `pnpm test:api`        | Run only API tests (needs Postgres: `pnpm db:up`)               |
| `pnpm test <feature>`  | Run one feature's tests, e.g. `pnpm test chores`                |
| `pnpm test:e2e`        | Build and start the Docker image, test it in a browser          |
| `pnpm screenshots`     | Phone screenshots of the demo, light and dark                   |
| `pnpm contract:update` | Rewrite `contract/api.json` and `contract/offline-changes.json` |
| `pnpm mutation`        | Mutation-test the chore schedule rules (Stryker)                |
| `pnpm lint`            | Lint everything with oxlint                                     |
| `pnpm format`          | Format everything with oxfmt                                    |
| `pnpm check`           | Format check, lint, typecheck, repo invariants, `knip`          |
| `pnpm db:up`           | Start Postgres (Docker) and wait until healthy                  |
| `pnpm db:down`         | Stop Postgres (data is kept in a Docker volume)                 |
| `pnpm db:generate`     | Generate a migration from the Drizzle schema                    |
| `pnpm db:migrate`      | Apply pending migrations                                        |
| `pnpm db:studio`       | Open Drizzle Studio                                             |
| `pnpm auth:generate`   | Regenerate the Better Auth Drizzle schema                       |
