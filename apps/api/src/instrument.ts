// Loaded before the application via Node's --import flag so Sentry can instrument Hono, Pino,
// and Postgres before those modules are imported.
import * as Sentry from "@sentry/node";

import { env } from "./env.ts";

if (env.SENTRY_DSN) {
  const environment = env.SENTRY_ENVIRONMENT ?? env.NODE_ENV;

  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment,
    release: env.SENTRY_RELEASE,
    integrations: [
      Sentry.honoIntegration(),
      Sentry.pinoIntegration({ log: { levels: ["info", "warn", "error", "fatal"] } }),
    ],
    // Sample every trace locally so verification traces always arrive; sample 10% in production.
    tracesSampleRate: environment === "production" ? 0.1 : 1.0,
  });
}
