# The Android app keeps its own session

The Android app (`apps/mobile`) signs in with Google's own account picker, sends the ID token Google gives it to the API's existing `POST /api/auth/sign-in/social`, and keeps the session cookie from the answer in the phone's encrypted storage (`expo-secure-store`). It sends that cookie, and the API's own origin, with each request (`src/lib/phone-platform.ts`).

The API needed no change: the session is the one a browser gets, so sign-out, account deletion, the demo and every household check work the same for both apps.

## Considered options

- **Better Auth's Expo plugin:** signs in through a browser tab and hands the session cookie back in a `taskhold://` link. Any app on the phone can register that scheme, and Android may then give the link, session included, to the wrong one. It would also add a plugin and a trusted origin to the API.
- **Bearer tokens (Better Auth's bearer plugin):** a second way to be signed in, with its own rules for the same-origin check and for ending a session.
- **The system's cookie jar:** React Native's `fetch` keeps cookies by itself, in a file that isn't encrypted and can't be read while the app opens, so the app couldn't tell whether it's signed in without asking the API.

## Consequences

- Google only gives a token to an app it knows by package name and signing key, so each signing key needs its own Android client in Google Cloud ([docs/development.md](../development.md#android-app)).
- The app states the origin that `requireSameOrigin` checks. That check protects browsers, which send cookies to an API without being asked; nothing else on the phone can send the app's cookie.
- When the API answers that the session is over, the cookie is dropped from the phone, as a browser would.
- Android's backup is off for the app, so neither the session nor the household's data leaves the phone in one.
