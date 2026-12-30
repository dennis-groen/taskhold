import path from "node:path";

import type { Plugin, Rolldown } from "vite";
import type { ManifestTransform, RuntimeCaching } from "workbox-build";

const LATER_MODULES = [
  "sentry.ts",
  "sentry-replay.ts",
  "lib/whats-new.ts",
  "features/reminders/components/ReminderCard.tsx",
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

export const LATER_FILES = [
  "**/archivo-extra-*.woff2",
  "**/archivo-latin-ext-*.woff2",
  "**/archivo-vietnamese-*.woff2",
  "**/apple-touch-icon.png",
  "**/icon-512.png",
  "**/manifest.webmanifest",
  "**/push-handler.js",
];

export const RUNTIME_CACHING: RuntimeCaching[] = [
  {
    urlPattern: ({ sameOrigin, url }) => sameOrigin && url.pathname.startsWith("/assets/"),
    handler: "CacheFirst",
    options: {
      cacheName: "taskhold-assets",
      expiration: { maxEntries: 80 },
      cacheableResponse: { statuses: [200] },
    },
  },
];

type Chunk = Rolldown.OutputChunk;

export function offlineFiles(src: string): { plugin: Plugin; transform: ManifestTransform } {
  const later = new Set(LATER_MODULES.map((file) => path.join(src, file)));
  const leftOut = new Set<string>();

  return {
    plugin: {
      name: "taskhold:offline-files",
      apply: "build",
      generateBundle(_options, bundle) {
        const chunks = Object.values(bundle).filter((file): file is Chunk => file.type === "chunk");
        const isLater = (chunk: Chunk) =>
          chunk.facadeModuleId !== null && later.has(chunk.facadeModuleId.split("?")[0] ?? "");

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
