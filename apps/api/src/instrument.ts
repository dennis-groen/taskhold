// Sentry error reporting, tracing and logs. index.ts imports this first, so in the bundle it runs
// before anything else. In development (tsx) it's also loaded with --import, so Sentry's runtime
// hook can instrument Hono, Pino and Postgres as they load; the bundle is instrumented at build
// time instead (rolldown.config.ts).
import * as Sentry from "@sentry/node";

import { env } from "./env.ts";
import { shouldReportError } from "./lib/errors.ts";

if (env.SENTRY_DSN) {
  const environment = env.SENTRY_ENVIRONMENT ?? env.NODE_ENV;

  // Only what this app uses: Sentry's defaults also instrument dozens of libraries it doesn't
  // have (Express, Mongo, AI clients, ...), and listing them keeps them out of the bundle
  Sentry.initWithoutDefaultIntegrations({
    dsn: env.SENTRY_DSN,
    environment,
    release: env.SENTRY_RELEASE,
    integrations: [
      // Sentry's own handling of events
      Sentry.eventFiltersIntegration(),
      Sentry.functionToStringIntegration(),
      Sentry.linkedErrorsIntegration(),
      Sentry.dedupeIntegration(),
      Sentry.requestDataIntegration(),
      Sentry.systemErrorIntegration(),
      Sentry.nodeContextIntegration(),
      Sentry.processSessionIntegration(),
      Sentry.onUncaughtExceptionIntegration(),
      Sentry.onUnhandledRejectionIntegration(),
      // Requests in and out: one scope per request, and spans for them
      Sentry.httpIntegration(),
      Sentry.nativeNodeFetchIntegration(),
      // Expected answers like a signed-out 401 are not errors to report
      Sentry.honoIntegration({ shouldHandleError: shouldReportError }),
      Sentry.pinoIntegration({ log: { levels: ["info", "warn", "error", "fatal"] } }),
      Sentry.postgresIntegration(),
    ],
    // Sample every trace locally so verification traces always arrive; sample 10% in production.
    tracesSampleRate: environment === "production" ? 0.1 : 1.0,
  });
}
