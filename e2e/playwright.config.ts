import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: ".",
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: baseURL ?? "http://localhost:3100",
    trace: "retain-on-failure",
  },
  projects: [{ name: "phone", use: devices["Pixel 7"] }],
  ...(!baseURL && {
    webServer: {
      command: "./serve-image.sh",
      url: "http://localhost:3100/api/health",
      timeout: 300_000,
      stdout: "ignore",
      stderr: "pipe",
      gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
    },
  }),
});
