import { writeFileSync } from "node:fs";
import path from "node:path";

import { sentryVitePlugin } from "@sentry/bundler-plugins/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import { defineConfig, type Plugin } from "vite";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { VitePWA } from "vite-plugin-pwa";
import type { ManifestTransform } from "workbox-build";

import { appChunks } from "./app-chunks.ts";
import { colorMixFallbacks } from "./color-mix-fallbacks.ts";
import { contentSecurityPolicy, withoutSonnerInlineStyles } from "./content-security-policy.ts";
import { iconWeights } from "./icon-weights.ts";
import { LATER_FILES, RUNTIME_CACHING, offlineFiles } from "./offline-files.ts";

// Optional comma-separated hosts (e.g. `.ts.net` for Tailscale) allowed to reach the dev server
const allowedHosts = process.env.VITE_ALLOWED_HOSTS?.split(",")
  .map((host) => host.trim())
  .filter(Boolean);

/**
 * Writes the files the service worker downloads, with their sizes, next to it as sw-files.json:
 * while a new version downloads, the What's new page counts them in Cache Storage to show how far
 * along it is (lib/new-version-worker.ts). Changes nothing the service worker does. `plugin`
 * learns where the build goes; `transform` is Workbox's last step, which writes the list there.
 */
function swFileList(): { plugin: Plugin; transform: ManifestTransform } {
  let outDir = "";
  return {
    plugin: {
      name: "taskhold:sw-file-list",
      configResolved(config) {
        outDir = path.resolve(config.root, config.build.outDir);
      },
    },
    transform(entries) {
      const files = entries.map(({ url, revision, size }) => ({ url, revision, size }));
      writeFileSync(path.join(outDir, "sw-files.json"), JSON.stringify(files));
      return { manifest: entries };
    },
  };
}
const swFiles = swFileList();
const chunks = appChunks(path.resolve(import.meta.dirname, "src/App.tsx"));
const offline = offlineFiles(path.resolve(import.meta.dirname, "src"));

// https://vite.dev/config/
export default defineConfig({
  define: {
    // When this build was made, shown on the What's new page so a version can be told apart
    "import.meta.env.VITE_BUILT_AT": JSON.stringify(Temporal.Now.instant().toString()),
  },
  plugins: [
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
    }),
    react(),
    tailwindcss({ optimize: false }),
    colorMixFallbacks(),
    babel({ presets: [reactCompilerPreset()] }),
    ...chunks.plugins,
    iconWeights(path.resolve(import.meta.dirname, "src")),
    contentSecurityPolicy(),
    withoutSonnerInlineStyles(),
    // A service worker that keeps the app itself (HTML, JS, CSS, fonts, icons) on the device, so
    // the installed app opens without a connection. API responses are never cached: they're private
    // and change all the time.
    swFiles.plugin,
    offline.plugin,
    VitePWA({
      // lib/version-switch.ts decides when an open app switches to a new version: never
      // while someone is looking at it
      registerType: "prompt",
      injectRegister: false,
      // The manifest is public/manifest.webmanifest, linked from index.html
      manifest: false,
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2,webmanifest}"],
        // What's kept only once fetched: offline-files.ts
        globIgnores: LATER_FILES,
        manifestTransforms: [offline.transform, swFiles.transform],
        runtimeCaching: RUNTIME_CACHING,
        // Every page is index.html; /api (including the Google sign-in callback) must reach the server
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        // The first service worker takes over pages already open, so a later update can reload them.
        // Later new versions still wait for lib/version-switch.ts.
        clientsClaim: true,
        // Shows chore reminders (public/push-handler.js)
        importScripts: ["/push-handler.js"],
      },
    }),
    // Must stay last: generates hidden source maps, uploads them to Sentry, and deletes .map files
    // from dist when SENTRY_AUTH_TOKEN is set at build time.
    sentryVitePlugin({
      org: "dennis-groen",
      project: "taskhold-frontend",
      authToken: process.env.SENTRY_AUTH_TOKEN,
      disable: !process.env.SENTRY_AUTH_TOKEN,
    }),
  ],
  build: {
    rolldownOptions: { output: { codeSplitting: chunks.codeSplitting } },
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  server: {
    proxy: {
      "/api": "http://localhost:3000",
    },
    ...(allowedHosts && allowedHosts.length > 0 && { allowedHosts }),
  },
  // `vite preview` serves the production build, with its Content Security Policy, the same way
  preview: {
    proxy: {
      "/api": "http://localhost:3000",
    },
  },
});
