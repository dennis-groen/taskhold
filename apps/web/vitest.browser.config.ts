import path from "node:path";

import tailwindcss from "@tailwindcss/vite";
import babel from "@rolldown/plugin-babel";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

// Browser tests for DOM-only wiring (focus, visualViewport, keyboard events, real browser layout).
// Pure logic and query commands stay in Node (*.test.ts).
export default defineConfig({
  // Tailwind, so a test that imports styles/globals.css lays out as the app does, and React
  // Compiler, so what it remembers between renders is what the app remembers
  plugins: [react(), tailwindcss(), babel({ presets: [reactCompilerPreset()] })],
  // Found when the run starts, so Vite never reloads a test halfway to bundle one it hadn't seen
  optimizeDeps: {
    include: [
      "@sentry/react",
      "@tanstack/react-router",
      "@base-ui/react/avatar",
      "@base-ui/react/button",
      "@base-ui/react/drawer",
      "input-otp",
      "@base-ui/react/input",
      "@tanstack/react-query",
    ],
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    include: ["src/**/*.browser.test.{ts,tsx}"],
    browser: {
      enabled: true,
      headless: true,
      // CHROMIUM_PATH points at a Chromium installed outside Playwright, as in cloud sessions,
      // whose preinstalled browser can be a different build from the one Playwright expects
      provider: playwright({ launchOptions: { executablePath: process.env.CHROMIUM_PATH } }),
      instances: [{ browser: "chromium" }],
    },
  },
});
