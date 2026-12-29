import path from "node:path";

import { defineConfig } from "vitest/config";

// Unit tests for the web app's pure logic; they run in Node, which has Temporal built in
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    // Faster to start than the default forks, and nothing here needs a process of its own. Files
    // stay isolated: they mock modules, and fail when they share them
    pool: "threads",
    include: ["src/**/*.test.{ts,tsx}"],
    exclude: ["src/**/*.browser.test.{ts,tsx}"],
  },
});
