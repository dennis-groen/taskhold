// Sentry error reporting, tracing and logs. index.ts imports this first, so in the bundle it runs
// before anything else. In development (tsx) it's also loaded with --import, so Sentry's runtime
// hook can instrument Hono, Pino and Postgres as they load; the bundle is instrumented at build
// time instead (rolldown.config.ts).
import * as Sentry from "@sentry/node";

import { env } from "./env.ts";
import { shouldReportError } from "./lib/errors.ts";
import { redactPath } from "./lib/redact-path.ts";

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
    // Sentry's defaults send whole requests. Ours carry House info's passwords and door codes, private
    // to-dos and sign-in codes, which are sealed in our own database and don't belong in anyone else's.
    dataCollection: {
      httpBodies: [],
      cookies: false,
      urlQueryParams: false,
      databaseQueryData: false,
      // The page a request came from can be an invite link
      httpHeaders: { request: { deny: ["referer"] }, response: true },
    },
    beforeSend(event) {
      if (event.request?.url) event.request.url = redactPath(event.request.url);
      return event;
    },
    beforeSendSpan(span) {
      span.name = redactPath(span.name);
      for (const [key, value] of Object.entries(span.attributes ?? {})) {
        if (typeof value === "string") span.attributes[key] = redactPath(value);
      }
      return span;
    },
    // Sample every trace locally so verification traces always arrive; sample 10% in production.
    tracesSampleRate: environment === "production" ? 0.1 : 1.0,
  });
}
