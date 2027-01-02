# Coding standards

Rules for reviewing a diff. Each one is a judgement call: anything a fixed pattern can catch belongs in `.oxlintrc.json` or `test/repo-invariants.test.ts` instead, and `pnpm check` already runs those. [AGENTS.md](AGENTS.md) and [ARCHITECTURE.md](ARCHITECTURE.md) hold the layout and layer rules; [docs/TESTING_STANDARDS.md](docs/TESTING_STANDARDS.md) holds the testing rules.

## Comments

A comment is allowed only when it contains an external `http://` or `https://` URL: the upstream issue, spec or docs page the code depends on. Everything else is deleted, including explanations, section dividers, TODOs and suppressions (`oxlint-disable`, `@ts-expect-error`) without a URL. Shebangs on line 1 are the only other exception. Our own URLs don't count.

- Say it in the code instead: a name, a type, a test's title. A rule people need goes in [docs/features.md](docs/features.md), a decision in an ADR.
- Fix what a suppression hides. If an upstream bug is the cause, put its URL in the same comment.
- Each `//` line is a comment of its own, so each needs a URL.

`pnpm lint:comments` lists every violation, in every language in the repo. `pnpm lint`, `pnpm check` and CI run it. It skips only generated files (`routeTree.gen.ts`, `apps/api/drizzle`, `pnpm-lock.yaml`) and Markdown. A new file type fails until `scripts/check-comments.ts` knows it.

## Older apps

An open app only switches to a new version when it comes back after a while in the background (see `apps/web/src/lib/version-switch.ts`), so the previous web build keeps talking to the new API for hours, or days on a tab that stays open. Every change to what the API sends or accepts has to work for that **older app**.

When a response shape changes, read it through main's web code (`git show main:<file>`) and answer both:

- **What does the older app show?** A new value it doesn't know (a new enum member, a new variant) must degrade to something true, not to a different valid value. A `unit` of `"month"` that the old form reads as `"week"` is a bug.
- **What does the older app send back?** An edit from it, even a rename, may send the whole field as it understood it. The API must not overwrite data the older app couldn't see.

Each answer the diff relies on has an API test that sends the older app's request (see "keeps a fixed rule when an app from before fixed repeats edits the chore" in `chores.test.ts`).

The contract test (`apps/api/src/app.contract.test.ts`) finds most of these for you: after `pnpm contract:update`, it compares every route's request schema and every `*Schema` response shape with main's, and fails on a request older apps send that the API would now turn down (a new required field, a tighter limit, a field no longer read, a route gone) or a response they couldn't read (a new enum member, a field that may now be missing, a changed type). A break that is right anyway goes in `contract/accepted-breaks.json` with the reason and the name of the older-app test above. It can't see a `.refine` or what a field means, so the two questions still stand.

The other way round, a **newer app reads what an older one saved**: after an update, a phone shows its saved copy until the API answers, and offline that can be days. A field the API now always sends is missing from that copy, whatever its type says. The contract test fails on one ("can still read what older apps saved on phones"). Read a missing one as something true (`SavedTrip` in `packages/core/src/features/shopping/shopping-trip.ts`), test that, and accept the break. It only sees responses with a `*Schema`.

## Offline changes waiting on phones

A change made offline is saved with its `vars` and sent later, possibly by an older app (`packages/core/src/lib/offline-changes.ts`). Bumping `VERSION` in `packages/core/src/lib/offline-cache.ts` throws every waiting change away, so it is the last resort, not the default:

Every change has example variables in `packages/core/src/offline-changes.contract.test.ts`; the API's contract test replays the requests they make, this branch's and main's, and fails when a change's variables change shape without a `VERSION` bump unless `contract/accepted-breaks.json` names the replay test below.

- **Additive:** a new `vars` field is optional, and both the web app's replay and the API read a missing one as the old behaviour. No bump. A test replays a change without the field (see "shows a repeat waiting from an older app, sent without a kind, as rolling" in `chores.changes.test.ts`).
- **Breaking:** a field is renamed, removed or changes meaning, or a change's key goes away. Bump `VERSION`. The repo invariants catch a key that goes away; the `vars` shape is for you to check.
- **A waiting change says what it was made against, and does nothing once that has moved on.** By the time it arrives, a housemate or the person's other device may have done the same thing. A tick or skip sends its day, an Undo names the entry it takes back, and moving a date sends the one it moves from; the API and the change's `apply` compare them with one shared rule (`chore-moves.ts` for chores, `todo-moves.ts` for to-dos) and leave the later change alone. A bare "undo the latest" or "set the date to" is a finding, unless it's an edit someone made in a form. Test it with sequences from two devices, some of them late (`late-changes.properties.test.ts`): each fix for one order of events tends to break another.

## Abuse and access

The repo is public and anyone can open a demo, so read every new route and job as someone trying to misuse it. Each rule below was a bug that shipped; each has a test to copy.

- **Every create has a ceiling.** Reads return whole collections, so one account that can add without limit slows the shared database for everyone. Count before inserting, answer 409 with a message for people, and keep a retry of an add that already got in working at the limit (`MAX_TODOS` in `todos.service.ts`; "still accepts a retry of an add that got in when the household is at its limit" in `chores.test.ts`). For a create with the app's own id, pass the count as `check` to `createOnce` (`lib/create-once.ts`), which skips it for a retry, and a lock on what the ceiling counts as `hold` (`holdTodos` in `todos.repo.ts`), with a `Promise.all` test at one below the limit ("when several are added at the same moment" in `todos.test.ts`). The same goes for anything a person can hold open: streams, demos, pushes.
- **An id or key the client sends proves ownership before it overwrites.** An upsert on a client-chosen id, or on a value like a push endpoint, must not hand an existing row to whoever sends it ("can't take over another household's chore by reusing its id" in `chores.test.ts`; "stay with their owner when someone else submits the endpoint without its secret" in `reminders.test.ts`). A create with the app's own id meets this through `createOnce` (`lib/create-once.ts`), whose `find` only sees the caller's rows.
- **A secret shared with a group is replaced when the group shrinks.** Everyone in a household sees the invite code, so leaving, being removed and deleting an account all replace it ("replaces the invite code when someone leaves, so they can't rejoin with it" in `households.test.ts`).
- **A secret a person types is sealed at rest.** A door code, alarm code or password has to be read back, so it can't be hashed; it is stored through `seal`/`unseal` in `lib/encryption.ts`, bound to the ids of the row it belongs to, so a leaked database or a copied row gives nothing away (`sealed-fields.ts`; "keeps an entry's fields sealed in the database, so a leaked copy doesn't give them away" in `house-info.test.ts`).
- **Whatever is set up before an `await` is released when that `await` throws.** A listener, slot or timer registered first and returned last leaks on every failed start, and browsers reconnect every few seconds ("stops listening and frees the slot when the first membership lookup fails" in `live.service.test.ts`).
- **A job over many people finishes when one of them fails.** Catch and log per person, then carry on, and send a person's devices in parallel so one slow push service can't stall the run ("carries on with the next person when sending to one fails" in `reminders.test.ts`).
- **A check-then-write under `householdWrites` serialises per household.** `householdWrites` holds the household row in share mode, so two housemates writing at once run concurrently. Any path that checks a uniqueness or slot constraint before writing serialises per household (`takeTurns` in `db/take-turns.ts`, like `holdMeals` in `meals.repo.ts`) or handles the conflict, with a `Promise.all` test ("housemates at the same moment" in `meals.test.ts`).

## Decisions live in plain modules

When a hook or component decides _when_ something happens (timers, guards, state carried across events), the decision goes in a plain module with tests next to it, and the hook only passes it the events and the time. Web tests run in Node without a DOM, so logic left inside a component goes untested. A diff that keeps such state in a component is a finding, not a smell. Copy `features/shopping/buy-again-chips.ts` (decides, tested) and `useBuyAgainChips` (connects it). This rule exists because the switch-on-return logic in `NewVersionSwitch.tsx` shipped untested and both reviewers found three bugs in it; it now lives in `lib/version-switch.ts`, tested with a fake service worker and clock (`NewVersionWorker`, like `PushDevice` in `features/reminders/browser-push-device.ts`). `local/frontend-state` enforces a ceiling of 4 `useState` calls and 1 `useEffect`/`useLayoutEffect` calling a local `useState` setter per web file, and in hooks and components 1 `let` that a callback changes and none at module level (the wake lock's guards were three such, and code review found three bugs in them; they now live in `lib/screen-wake-lock.ts`, tested with a fake `WakeLockDevice`), with a shrink-only allowlist in `lint/frontend-state-allowlist.json` for pre-existing files.

## Effects

New effects (`useEffect`, `useLayoutEffect`, `useInsertionEffect`) are banned: they run at times nobody reading the component expects, and bring stale values, loops and missed cleanups. `local/no-new-effects` holds each file to the effects it had when the ban came in, listed in `lint/effects-allowlist.json`. Those are debt, not examples to copy. Build it with one of these instead:

- **A value that follows from props or state:** compute it while rendering.
- **Something a person did:** do it in the event handler, or in the area's `*-commands.ts`.
- **Data from the API:** a query in `*.queries.ts`.
- **Something outside React that changes** (a browser API, a timer, a plain module's state): a module with `subscribe` and a snapshot, read with `useSyncExternalStore`. Copy `packages/core/src/lib/use-today.ts`.
- **A DOM node to focus, measure or observe:** a ref callback, which can return its cleanup.
- **State that starts over for another item:** a `key`.

If none fits, **stop and tell the user**: what it has to do, and why each of these falls short. Only the user approves an effect, and only then does its file's `maxEffects` go up, in the same diff. Claude Code asks the user before each edit to the allowlist, lowering a cap included, and a hook refuses shell commands that write to it, so change it with the Edit tool. Replacing an effect with a different one in a file that has a cap needs the same yes, though lint can't see it. When nobody is there to answer, leave the effect out and report what it blocked.

## Docs follow the rules

A diff that changes what a feature does updates the rule where it's written down: [docs/features.md](docs/features.md) for the behaviour, [GLOSSARY.md](GLOSSARY.md) for a word that changed meaning, and an ADR in `docs/adr/` for a decision someone would otherwise reverse.

The [README](README.md) is the first thing a visitor reads, so a diff updates it when it:

- **Adds or removes a feature:** its line under "What it does".
- **Visibly changes a page the README shows:** its screenshot, retaken with `pnpm screenshots --readme`.

## What's new

A diff that changes something people can see or do (a new screen, a new way to do something, a change in how a thing behaves) adds a What's new entry at the top of `WHATS_NEW` in `apps/web/src/lib/whats-new.ts`: a title and a sentence or two in the words someone using the app would use. Refactors, dependency bumps, CI work and fixes nobody would notice don't get one: a new version without an entry switches silently. `area` (its icon and colour) and `link` (the page Show me opens) are optional. An entry's `id` never changes once shipped, since devices remember the newest one they've seen by it.
