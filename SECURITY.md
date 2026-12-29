# Security Policy

## Reporting a vulnerability

If you discover a security vulnerability in taskhold, please **do not open a public GitHub issue**.

Instead, report it privately using [GitHub Security Advisories](https://github.com/dennis-groen/taskhold/security/advisories/new) on this repository. Include:

- A clear description of the issue and potential impact
- Steps to reproduce or a proof of concept
- Any suggested mitigation, if you have one

Reports will be reviewed and addressed as quickly as possible.

## Supported versions

Only the latest `main` is supported; it's what runs at https://taskhold.lunexa.dev. Fixes land there, with no backports.

## Testing

Please test against your own copy (see the README's "Getting started") or a demo household on the live site, which is yours alone and deleted after a day. Don't access other people's data, and don't run load or denial-of-service tests against the live site.

## Scope

Security-relevant areas of the codebase include:

- Authentication, sessions, and origin checks (`apps/api/src/features/auth/`, `apps/api/src/lib/same-origin.ts`)
- Household/user data isolation across API features (`apps/api/src/features/`)
- Encryption at rest: House info, item photos and Google tokens in the database (`apps/api/src/lib/encryption.ts`, `apps/api/src/features/house-info/sealed-fields.ts`, `apps/api/src/features/shopping/shopping-photos.repo.ts`, `DATA_ENCRYPTION_KEY`)
- Demo mode: sealed demo households and their limits (`apps/api/src/features/demo/`)
- Web Push endpoint validation and subscription ownership (`apps/api/src/features/reminders/`)
- Content Security Policy and security headers (`apps/web/content-security-policy.ts`, `apps/api/src/server.ts`, `apps/api/src/app.ts`)

## Not a vulnerability

These work as intended. Each says where the intent ends: past that point it's a real finding, so please report it.

- **Members of a household trust each other.** Any member can read, change and delete everything the household shares, House info included, whoever added it. Only the owner can remove someone or replace the invite code. It's a finding when someone outside the household can do any of this, when a member can do what only the owner may, or when a housemate can see or change someone's private to-dos.
- **An invite code lets in whoever has it.** Every member sees the code, it doesn't expire, and nobody approves a join. Before joining, a signed-in person with the code sees the household's name and its members' names and pictures. It's a finding when an old code still works after the owner replaced it or someone left or was removed, when the preview shows more than that, or when someone gets past the limit of 10 wrong codes in 15 minutes per Google account.
- **"Shown as dots" only hides a line on screen.** The API sends the value to every member, and the Wi-Fi QR code contains the password ([features](docs/features.md#house-info)).
- **The phone keeps a readable copy.** Lists, chores, to-dos and House info, door codes and Wi-Fi passwords included, are stored unencrypted in the browser so they work offline ([ADR 0003](docs/adr/0003-house-info-is-kept-offline.md)). Someone holding the unlocked phone can read them. It's a finding when that copy is still there after signing out, or is shown to the next person who signs in.
- **Removal and "Sign out of other devices" reach a phone when it's next online.** Until then it keeps its copy. The API refuses a signed-out device at its next request; a live stream it already had open can last up to 15 minutes more, and carries only which area changed, never what. It's a finding when a request with an ended session, or from a removed member, still gets the household's data.
- **The server can read House info and item photos.** They're encrypted against a leaked database or backup, not end to end, so whoever has both the database and `DATA_ENCRYPTION_KEY` can open them ([ADR 0005](docs/adr/0005-house-info-is-encrypted-at-rest.md)). It's a finding when they can be read from the database alone, or turn up in logs or Sentry.
- **Anyone can start a demo without signing in.** One address can have 5 at once, there are 500 at most, and a demo can make 1,000 changes. It's a finding when a demo gets past those limits, reaches another household, or sends a notification.
- **`/api/health` shows the running commit, and the web app contains its Sentry DSN.** The code is public, and a DSN can only send reports.

Reports that only quote a scanner, such as a missing header or an old dependency, need a way to use it against taskhold.
