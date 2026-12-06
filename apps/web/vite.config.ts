import path from "node:path";

import { sentryVitePlugin } from "@sentry/bundler-plugins/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import { paraglideVitePlugin } from "@inlang/paraglide-js";
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { VitePWA } from "vite-plugin-pwa";

import { contentSecurityPolicy, withoutSonnerInlineStyles } from "./content-security-policy.ts";

// Optional comma-separated hosts (e.g. `.ts.net` for Tailscale) allowed to reach the dev server
const allowedHosts = process.env.VITE_ALLOWED_HOSTS?.split(",")
  .map((host) => host.trim())
  .filter(Boolean);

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
    // The app's words (messages/*.json) compiled to typed functions in src/paraglide. The same
    // options as the `messages` script in package.json, which compiles them before typecheck and tests
    paraglideVitePlugin({
      project: "./project.inlang",
      outdir: "./src/paraglide",
      strategy: ["baseLocale"],
    }),
    react(),
    tailwindcss(),
    babel({ presets: [reactCompilerPreset()] }),
    contentSecurityPolicy(),
    withoutSonnerInlineStyles(),
    // A service worker that keeps the app itself (HTML, JS, CSS, fonts, icons) on the device, so
    // the installed app opens without a connection. API responses are never cached: they're private
    // and change all the time.
    VitePWA({
      // components/NewVersionSwitch.tsx decides when an open app switches to a new version: never
      // while someone is looking at it
      registerType: "prompt",
      injectRegister: false,
      // The manifest is public/manifest.webmanifest, linked from index.html
      manifest: false,
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2,webmanifest}"],
        // Every page is index.html; /api (including the Google sign-in callback) must reach the server
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        // The first service worker takes over pages already open, so a later update can reload them.
        // Later new versions still wait for NewVersionSwitch.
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
