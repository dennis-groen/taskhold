# Offline files are guarded by package, not by byte

Every page that works offline is downloaded to the phone ahead of time. `test/bundle-size.test.ts` keeps that in check in two ways. It lists the npm packages allowed in those files, so a new one fails until someone decides it belongs offline. And it limits what a phone downloads, compressed, to 750 KiB, with 200 kB of JavaScript before the first paint. Both limits sit well above today's size (about 540 KiB and 158 kB in January 2027).

## Considered options

- **A shrink-only cap on uncompressed bytes:** what we had. It sat within a few bytes of the current size, so ordinary features failed it. It was raised 11 times in two weeks, usually by 1 KiB, and code was reshaped to fit. Phones download brotli, about a third of what it counted.
- **Comparing each pull request with main:** no cap to maintain, but it needs a second build or a stored size, and someone still has to judge each difference.
- **No check:** a static import of Sentry would add it to every phone's download, and nothing would say so.

## Consequences

- Our own code, and packages already listed, can grow unnoticed until they reach the limit.
- At a limit, keep rarely used pages only once they're opened (`LATER_MODULES` in `apps/web/offline-files.ts`) or raise it on purpose. Don't squeeze code to fit.
- A dependency update that adds or drops a package in the offline files needs its line in `OFFLINE_PACKAGES` changed.
