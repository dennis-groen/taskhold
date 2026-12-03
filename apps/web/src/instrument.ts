import * as Sentry from "@sentry/react";

import { router } from "@/router.tsx";

function envString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

/** Initializes Sentry for the web app when VITE_SENTRY_DSN is configured. */
export function initSentry(): void {
  const dsn = envString(import.meta.env.VITE_SENTRY_DSN);
  if (!dsn) return;

  const environment = envString(import.meta.env.VITE_SENTRY_ENVIRONMENT) ?? import.meta.env.MODE;
  const release =
    envString(import.meta.env.VITE_SENTRY_RELEASE) ?? envString(import.meta.env.VITE_BUILT_AT);

  Sentry.init({
    dsn,
    environment,
    release,
    integrations: [
      Sentry.tanstackRouterBrowserTracingIntegration(router),
      Sentry.replayIntegration(),
    ],
    // Sample every trace locally so verification traces always arrive; sample 10% in production.
    tracesSampleRate: import.meta.env.PROD ? 0.1 : 1.0,
    // The API is served from the same origin (/api).
    tracePropagationTargets: [/^\//],
    replaysSessionSampleRate: 0.1,
    replaysOnErrorSampleRate: 1.0,
  });
}
