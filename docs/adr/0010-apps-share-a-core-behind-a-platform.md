# Apps share a core behind a platform

taskhold has an Android app, in React Native, next to the PWA. Most of what the web app knew had nothing to do with a browser: which requests to send, how an offline change shows and rolls back, what a tap says, how dates read. That code moved to `packages/core`, and both apps import it. Screens aren't shared: each app draws its own.

What a device does differently sits behind one typed interface, `Platform` (`packages/core/src/lib/platform.ts`): requests, the live stream, ids, storage, photos, toasts and notifications. Each app installs its own once, before it opens. A missing part is a type error, not a crash on someone's phone.

Core typechecks without the DOM's or Node's types. A lint rule could miss a global nobody thought to list; the compiler can't.

## Considered options

- **One Expo app for web too (React Native Web):** one set of screens, but it would mean rewriting a finished PWA, and losing its service worker, small first load and native HTML controls.
- **Copying the logic into the phone app:** quickest to start, and then every offline fix has to be made twice. Changes waiting on a phone have to keep their shape across versions, so two copies drifting apart would lose people's edits.
- **`.native.ts` files beside the web ones:** the bundler picks one by file name, so a missing or mismatched file only shows when that app runs.
- **Passing the platform into every function:** no global to install, but nearly every command and change would carry an argument that has one value for the life of the app.

## Consequences

- `platform()` fails until it's installed, so no module may ask for it while loading. A test loads every module to check.
- Storage reads are synchronous, as `localStorage` is. The Android app uses `expo-sqlite`'s key-value store, which is synchronous; AsyncStorage isn't.
- Client logic goes in core unless it needs the DOM. Lint, `test/core-package.test.ts` and the compiler refuse the common ways to get this wrong.
- What's saved on people's devices kept its keys and shape in the move, so changes waiting offline carried over.
