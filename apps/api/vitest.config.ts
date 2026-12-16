import { defineConfig } from "vitest/config";

// Tests run the Hono app in-process (app.request) against a separate database, so they never
// touch dev data. Point TEST_DATABASE_URL elsewhere in CI.
const databaseUrl =
  process.env.TEST_DATABASE_URL ?? "postgres://taskhold:taskhold@localhost:5432/taskhold_test";

export default defineConfig({
  test: {
    // Read in tests with inject(): src may not read process.env (env.ts validates the app's)
    provide: {
      // Main's commit for the contract test to compare with (app.contract.test.ts)
      contractBase: process.env.CONTRACT_BASE ?? "",
      propertyRuns: Number(process.env.FC_RUNS ?? 1_000),
    },
    include: ["src/**/*.test.ts"],
    globalSetup: ["test/global-setup.ts"],
    // Set before any app module loads, so env.ts validates these instead of .env
    env: {
      NODE_ENV: "test",
      DATABASE_URL: databaseUrl,
      BETTER_AUTH_URL: "http://localhost:5173",
      BETTER_AUTH_SECRET: "test-secret-that-is-at-least-32-characters-long",
      // 32 bytes for tests only
      DATA_ENCRYPTION_KEY: "dGVzdC1rZXktb2YtMzItYnl0ZXMtZm9yLXRhc2tob2w=",
      GOOGLE_CLIENT_ID: "test-client-id",
      GOOGLE_CLIENT_SECRET: "test-client-secret",
      // A key pair made for tests only; nothing is sent with it (tests replace the sender)
      VAPID_PUBLIC_KEY:
        "BJmFp5ljzAvIMoEFfZlOuNcZ6QRA_VZXj1L7ktl1DzUAaPbYH2pkesy-H0FPihV6M7rj0TfOToLKx3DDeOp_12A",
      VAPID_PRIVATE_KEY: "j7G5wqtn5VjmDS6-lmW9LMHTjiawZHI6g-d2fvs9960",
      DEMO_MODE: "true",
      LOG_LEVEL: "silent",
      LOG_FORMAT: "json",
    },
  },
});
