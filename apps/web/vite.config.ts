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

const allowedHosts = process.env.VITE_ALLOWED_HOSTS?.split(",")
  .map((host) => host.trim())
  .filter(Boolean);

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
    "import.meta.env.VITE_BUILT_AT": JSON.stringify(Temporal.Now.instant().toString()),
  },
  plugins: [
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
      routeTreeFileHeader: [],
    }),
    react(),
    tailwindcss({ optimize: false }),
    colorMixFallbacks(),
    babel({ presets: [reactCompilerPreset()] }),
    ...chunks.plugins,
    iconWeights(path.resolve(import.meta.dirname, "src")),
    contentSecurityPolicy(),
    withoutSonnerInlineStyles(),
    swFiles.plugin,
    offline.plugin,
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      manifest: false,
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2,webmanifest}"],
        globIgnores: LATER_FILES,
        manifestTransforms: [offline.transform, swFiles.transform],
        runtimeCaching: RUNTIME_CACHING,
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        importScripts: ["/push-handler.js"],
      },
    }),
    sentryVitePlugin({
      org: "dennis-groen",
      project: "taskhold-frontend",
      authToken: process.env.SENTRY_AUTH_TOKEN,
      disable: !process.env.SENTRY_AUTH_TOKEN,
      release: { inject: false },
    }),
  ],
  build: {
    chunkImportMap: true,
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
  preview: {
    proxy: {
      "/api": "http://localhost:3000",
    },
  },
});
