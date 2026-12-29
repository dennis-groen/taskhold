// Which of the app's files the service worker keeps on the device as soon as it installs (the
// precache), and which it keeps only once they've been fetched. Everything a page needs offline is
// precached. Left for later:
// - Sentry, which can't send anything offline anyway
// - pages that need a connection to do anything: signing in, setting up or joining a household, an
//   invite, the account, notification settings
// - What's new: it's opened from the toast after a new version arrives, which needed a
//   connection, and its button looks for a newer one. Its notes too, which only ever grow: without
//   them the toast waits for the next start with a connection
// - the latin-ext, Vietnamese and extra (arrows, fractions, symbols) cuts of Archivo; until one is
//   fetched, offline text that needs it falls back to the system font for those characters
// - the manifest and the two icons only the browser itself fetches, to install the app or keep its
//   name and icon up to date (icon-192 stays: notifications show it)
// - push-handler.js: the service worker imports it, and browsers keep that copy with the worker
// Except for those last four, such a file is still kept once it's been fetched (RUNTIME_CACHING).
// A chunk that a precached chunk imports stays precached, so leaving a page out never breaks
// another page offline.
// test/bundle-size.test.ts holds the precache to its budget.
import path from "node:path";

import type { Plugin, Rolldown } from "vite";
import type { ManifestTransform, RuntimeCaching } from "workbox-build";

/** Modules, from apps/web/src, whose chunks aren't precached */
const LATER_MODULES = [
  "sentry.ts",
  "sentry-replay.ts",
  "lib/whats-new.ts",
  "routes/index.tsx",
  "routes/join.$code.tsx",
  "routes/onboarding.tsx",
  "routes/onboarding/index.tsx",
  "routes/onboarding/create.tsx",
  "routes/onboarding/join.tsx",
  "routes/_household/invite.tsx",
  "routes/_household/household/account.tsx",
  "routes/_household/household/notifications.tsx",
  "routes/_household/household/whats-new.tsx",
];

/** Files other than chunks that aren't precached, as Workbox globs */
export const LATER_FILES = [
  "**/archivo-extra-*.woff2",
  "**/archivo-latin-ext-*.woff2",
  "**/archivo-vietnamese-*.woff2",
  "**/apple-touch-icon.png",
  "**/icon-512.png",
  "**/manifest.webmanifest",
  "**/push-handler.js",
];

/** Keeps each built file the first time it's fetched: their names change with their content */
export const RUNTIME_CACHING: RuntimeCaching[] = [
  {
    urlPattern: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith("/assets/"),
    handler: "CacheFirst",
    options: {
      cacheName: "taskhold-assets",
      // Old versions' files go once there are more than these
      expiration: { maxEntries: 80 },
      cacheableResponse: { statuses: [200] },
    },
  },
];

type Chunk = Rolldown.OutputChunk;

/**
 * `plugin` works out which chunks to leave out once the build is done; `transform`, a step of
 * Workbox's, leaves them out of the precache.
 */
export function offlineFiles(src: string): { plugin: Plugin; transform: ManifestTransform } {
  const later = new Set(LATER_MODULES.map((file) => path.join(src, file)));
  const leftOut = new Set<string>();

  return {
    plugin: {
      name: "taskhold:offline-files",
      apply: "build",
      generateBundle(_options, bundle) {
        const chunks = Object.values(bundle).filter((file): file is Chunk => file.type === "chunk");
        // A route's page is a chunk of its own: src/routes/x.tsx?tsr-split=component
        const isLater = (chunk: Chunk) =>
          chunk.facadeModuleId !== null && later.has(chunk.facadeModuleId.split("?")[0] ?? "");

        // Every chunk a precached entry or page needs, and everything those import
        const kept = new Set<string>();
        const keep = (fileName: string) => {
          if (kept.has(fileName)) return;
          kept.add(fileName);
          const chunk = bundle[fileName];
          if (chunk?.type === "chunk") chunk.imports.forEach(keep);
        };
        for (const chunk of chunks) {
          if ((chunk.isEntry || chunk.isDynamicEntry) && !isLater(chunk)) keep(chunk.fileName);
        }

        leftOut.clear();
        for (const chunk of chunks) if (!kept.has(chunk.fileName)) leftOut.add(chunk.fileName);
        // A module renamed or moved would otherwise quietly go back into the precache
        const found = new Set(
          chunks.filter(isLater).map((chunk) => chunk.facadeModuleId?.split("?")[0]),
        );
        const missing = [...later].filter((module) => !found.has(module));
        if (missing.length > 0) {
          throw new Error(
            `offline-files: no chunk for ${missing.join(", ")}; update LATER_MODULES`,
          );
        }
      },
    },
    transform(entries) {
      return { manifest: entries.filter((entry) => !leftOut.has(entry.url)) };
    },
  };
}
