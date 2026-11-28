# Coding standards

Rules for reviewing a diff. Each one is a judgement call: anything a fixed pattern can catch belongs in `.oxlintrc.json` or `test/repo-invariants.test.ts` instead, and `pnpm check` already runs those. [AGENTS.md](AGENTS.md) and [ARCHITECTURE.md](ARCHITECTURE.md) hold the layout and layer rules.

## Older apps

An installed app is rarely reloaded (see `apps/web/src/components/UpdatePrompt.tsx`), so the previous web build keeps talking to the new API for days. Every change to what the API sends or accepts has to work for that **older app**.

When a response shape changes, read it through main's web code (`git show main:<file>`) and answer both:

- **What does the older app show?** A new value it doesn't know (a new enum member, a new variant) must degrade to something true, not to a different valid value. A `unit` of `"month"` that the old form reads as `"week"` is a bug.
- **What does the older app send back?** An edit from it, even a rename, may send the whole field as it understood it. The API must not overwrite data the older app couldn't see.

Each answer the diff relies on has an API test that sends the older app's request (see "keeps a fixed rule when an app from before fixed repeats edits the chore" in `chores.test.ts`).

## Offline changes waiting on phones

A change made offline is saved with its `vars` and sent later, possibly by an older app (`apps/web/src/lib/offline-changes.ts`). Bumping `VERSION` in `apps/web/src/lib/offline-cache.ts` throws every waiting change away, so it is the last resort, not the default:

- **Additive:** a new `vars` field is optional, and both the web app's replay and the API read a missing one as the old behaviour. No bump. A test replays a change without the field (see "shows a repeat waiting from an older app, sent without a kind, as rolling" in `chores.changes.test.ts`).
- **Breaking:** a field is renamed, removed or changes meaning, or a change's key goes away. Bump `VERSION`. The repo invariants catch a key that goes away; the `vars` shape is for you to check.

## Docs follow the rules

A diff that changes what a feature does updates the rule where it's written down: [docs/features.md](docs/features.md) for the behaviour, [GLOSSARY.md](GLOSSARY.md) for a word that changed meaning, and an ADR in `docs/adr/` for a decision someone would otherwise reverse.
