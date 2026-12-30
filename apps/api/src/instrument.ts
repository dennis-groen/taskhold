import * as Sentry from "@sentry/node";

import { env } from "./env.ts";
import { shouldReportError } from "./lib/errors.ts";
import { redactPath } from "./lib/redact-path.ts";

if (env.SENTRY_DSN) {
  const environment = env.SENTRY_ENVIRONMENT ?? env.NODE_ENV;

  Sentry.initWithoutDefaultIntegrations({
    dsn: env.SENTRY_DSN,
    environment,
    release: env.SENTRY_RELEASE,
    integrations: [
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
      Sentry.httpIntegration(),
      Sentry.nativeNodeFetchIntegration(),
      Sentry.honoIntegration({ shouldHandleError: shouldReportError }),
      Sentry.pinoIntegration({ log: { levels: ["info", "warn", "error", "fatal"] } }),
      Sentry.postgresIntegration(),
    ],
    dataCollection: {
      httpBodies: [],
      cookies: false,
      urlQueryParams: false,
      databaseQueryData: false,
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
    tracesSampleRate: environment === "production" ? 0.1 : 1.0,
  });
}
