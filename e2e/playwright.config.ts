import { defineConfig, devices } from "@playwright/test";

// The browser test runs against the Docker image as it ships. Locally Playwright builds and starts
// it on port 3100 (E2E_PORT for another) and stops it afterwards, or, where Docker isn't running (cloud
// sessions, pnpm verify), the same production builds straight on Node: serve.ts decides. CI starts the
// image itself and sets E2E_BASE_URL, which skips that; so does pointing E2E_BASE_URL anywhere else.
// The config lives in e2e/ so the folder's tsconfig covers it (pnpm test:e2e passes --config).
const baseURL = process.env.E2E_BASE_URL;
const local = `http://localhost:${process.env.E2E_PORT ?? "3100"}`;

export default defineConfig({
  testDir: ".",
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: baseURL ?? local,
    trace: "retain-on-failure",
    // A Chromium installed outside Playwright, as in cloud sessions
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  // Phone-first, so a phone-sized Chromium
  projects: [{ name: "phone", use: devices["Pixel 7"] }],
  ...(!baseURL && {
    webServer: {
      command: "node serve.ts",
      url: `${local}/api/health`,
      // The image builds first; a cached build takes seconds, a cold one a few minutes
      timeout: 300_000,
      stdout: "ignore",
      stderr: "pipe",
      // Lets docker run pass the signal on, so the container (or the API and its database) goes with the test
      gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
    },
  }),
});
