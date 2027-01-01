# Scripts import each other through an import map

Script names carry a hash of their content, and a script that imports another holds its name. So one changed line renamed the file it was in, then every file importing that one: a small refactor made phones download 36 of the 119 offline files again, about 190 KiB compressed. Two builds of the same commit did the same, because the build time is in the code.

With Vite's `build.chunkImportMap`, scripts import by a name that stays the same, and a map in `index.html` points it at the current file. The same refactor now downloads `index.html` and two scripts, about 37 KiB.

Sentry's build plugin no longer writes the release into the startup scripts (`release.inject: false`), which renamed React's file on every deploy. `instrument.ts` already passes the release to Sentry.

## Considered options

- **Taking the build time out of the code:** helps only when nothing else changed. Nearly every change touches the app's own chunk, which most pages import.
- **Fewer, larger chunks:** fewer names to change, but every change downloads a larger file.

## Consequences

- Vite marks the option experimental. Turning it off again is safe: the next update downloads everything once.
- The map is an inline script, so the Content Security Policy has to hold its hash. `content-security-policy.ts` writes the policy from the finished page.
- A browser without import maps (Safari before 16.4) can't open the app. Vite's default build target starts at the same version.
- `index.html` grows from 3 to 12 KiB, about 4 KiB compressed.
- The first update that has the map downloads nearly everything once, since every script's name changes.
