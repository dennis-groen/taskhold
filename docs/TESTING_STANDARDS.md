# Testing standards

How tests are chosen, structured and reviewed in `taskhold`. [docs/development.md](development.md#tests) covers how to run them; [CODING_STANDARDS.md](../CODING_STANDARDS.md) covers the product and security rules they enforce.

## Pick the lowest layer that proves the behaviour

| Layer               | Files                                                                                                     | Runs in                           | Use it for                                                                                                                                                                              |
| ------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Unit & command**  | `packages/core/src/**/*.test.ts`, `apps/web/src/**/*.test.ts`, `apps/api/src/**/*.test.ts` (pure modules) | Node (Vitest)                     | Pure rules, parsers, ranking, date helpers (native + polyfill `Temporal`), offline changes (`*.changes.test.ts`), and area commands (`*-commands.test.ts`) against a real `QueryClient` |
| **API integration** | `apps/api/src/features/*/*.test.ts`                                                                       | Node + Postgres (`taskhold_test`) | Every route's contract, auth and household isolation (404s for other households), older-app compatibility, ceilings, concurrency (`Promise.all`), and database constraints              |
| **Android screens** | `apps/mobile/src/**/*.test.tsx`                                                                           | Node (Jest, Expo's preset)        | What someone sees and can do in the Android app, opened whole with a made-up phone and API (`apps/mobile/test/open-app.tsx`). Rules shared with the web app are tested in core          |
| **Browser Mode**    | `apps/web/src/**/*.browser.test.tsx`                                                                      | Headless Chromium (Vitest)        | Thin DOM-only wiring that Node can't reproduce: focus/blur order, ARIA links (`aria-describedby`, `aria-invalid`), keyboard shortcuts, `visualViewport`, or computed layout             |
| **End-to-end**      | `e2e/`                                                                                                    | Built Docker image + Playwright   | Packaging, CSP, service worker installation, and live updates across the real built app                                                                                                 |

A rule that must hold for every input, not only the cases someone thought of (dates, repeat rules, time away), gets [fast-check](https://fast-check.dev) properties beside its examples, as `chore-schedule.properties.test.ts` does, with a fixed seed so a failure is the same everywhere. `pnpm mutation` then shows which changes to the rule no test notices.

When a hook or component decides _when_ or _what_ happens (timers, guards, state carried across events), keep the decision in a plain `.ts` module tested in Node ([CODING_STANDARDS.md](../CODING_STANDARDS.md#decisions-live-in-plain-modules)). Reach for `*.browser.test.tsx` only when the thing that could break is the browser itself — never to compensate for business logic left inside a component.

## Mock at system boundaries only

- **Never mock internal collaborators.** API tests run against real Postgres (`taskhold_test`) through the real Hono app and real Better Auth sessions. Command and change tests run against a real `QueryClient`. Browser tests render against a real Chromium DOM.
- **Stub only true external boundaries:** outbound HTTP/RPC calls in web command tests, Web Push delivery, or browser capabilities that require external hardware/services.
- **Prefer explicit inputs over global stubs.** Pass the current instant or clock as a parameter (as `chore-schedule.ts` and `version-switch.ts` do) instead of monkey-patching globals.
- **In core, swap the platform, not globals.** Every core test starts with a fresh `memoryPlatform()` (`packages/core/src/lib/memory-platform.ts`). Replace the one part a test is about: `installPlatform(memoryPlatform({ showToast }))`. It has no network, so a test that sends something without supplying `fetch` fails.

## What earns a test its place

Every test should be able to fail when a real user-visible bug is introduced, and stay green across internal refactors.

- **Assert on observable outcomes, not internals:** HTTP status and response bodies, persisted rows, `QueryClient` cache and user-facing toasts, or accessible DOM state (`getByRole`, `getByLabelText`, `toHaveFocus`, `toHaveAttribute`). Don't assert that a private helper was called or inspect internal component state.
- **Skip tautologies and glue tests:** Don't test that a mock returns what the test just configured it to return, that TypeScript types hold, or that a wrapper forwards props unchanged.
- **Name tests after the rule they guard:** Write plain-English behaviour statements (e.g. `"keeps a fixed rule when an app from before fixed repeats edits the chore"`, `"moves focus to the invalid field, links aria-describedby, and clears on input"`).
- **Test boundaries and failure modes once per rule:**
  - Every API route: 404 for another household or another user's private resource.
  - Every response or offline-change shape change: an explicit older-app compatibility test.
  - Every create ceiling: rejected at the limit with 409, while retrying an add that already landed still succeeds.
  - Every check-then-write under `householdWrites`: a `Promise.all` concurrency test.
  - Every DOM wiring test: real focus, keyboard, or ARIA behaviour without mocking DOM primitives.

## Wait for the thing, not for a time

A test that sleeps 150 ms fails at random on a busy machine and wastes the time on a fast one. `local/no-fixed-wait` refuses it in `*.test.ts(x)` and `apps/api/test/`. A delay of 0 is allowed: it only lets queued work run.

- **Something should happen:** `vi.waitFor` or `vi.waitUntil`, or Playwright's `expect(locator)`.
- **Nothing should arrive:** send something afterwards that does arrive, wait for that, and check nothing came before it. Make it one the test can tell from what shouldn't come. Live updates arrive in the order they're committed (`receivedByNow` in `live.test.ts`).
- **One write should wait for another:** `someoneWaitsFor` in `apps/api/test/lock-waits.ts` asks Postgres who is waiting for whose lock.
- **Something slow:** a promise the test resolves itself (`deferred()` in `apps/api/test/deferred.ts`).

A stand-in that has to be slow waits on a promise the test resolves (`heldAnswers` in `e2e/notifications.test.ts`). The screenshot scenes (`e2e/scenes/`) aren't covered: they wait for animations to finish before a shot.

## Vertical-slice workflow

1. Start from the behaviour change or bug report and pick the lowest layer in the table above that genuinely exercises it.
2. Write the test first (or extend the nearest feature test) and watch it fail for the right reason.
3. Implement the minimum change to make it pass, keeping decisions in plain modules.
4. Run `pnpm check` and the relevant test suite (`pnpm test <feature>`, `pnpm test:browser`, or `pnpm test`).
