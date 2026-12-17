// Error reporting without Sentry in the first chunk. Sentry (sentry.ts) arrives with a dynamic
// import once the browser is idle after the first paint, or at the first error, whichever comes
// first. Errors before then wait in a queue and are sent once it has started.
import type { BrowserOptions } from "@sentry/react";
import type { AnyRouter } from "@tanstack/react-router";
import type { ErrorInfo } from "react";

type Sentry = typeof import("./sentry.ts");
type Report = (sentry: Sentry) => void;

/** Share of sessions whose replay is recorded. Replay is loaded only for those. */
const REPLAY_SAMPLE_RATE = 0.1;
/** How long Sentry waits for an idle moment before loading anyway */
const IDLE_TIMEOUT_MS = 10_000;

type ErrorReporterOptions = {
  /** What Sentry starts with; without a DSN nothing is loaded and nothing is reported */
  options: BrowserOptions;
  load?: () => Promise<Sentry>;
  /** Where uncaught errors and unhandled rejections arrive */
  target?: EventTarget;
  /** Decides whether this session's replay is recorded: [0, 1), like Math.random */
  random?: () => number;
  whenIdle?: (load: () => void) => void;
};

export type ErrorReporter = {
  /** Starts queueing uncaught errors. Call first, before any other code can throw. */
  listen: () => void;
  /** For createRoot's onUncaughtError, onCaughtError and onRecoverableError */
  reportReactError: (error: unknown, errorInfo: ErrorInfo) => void;
  /** Sentry traces page loads and navigations through the app's router once it exists */
  traceRouter: (router: AnyRouter) => void;
  /** Loads Sentry when the browser is next idle. Call after the first paint. */
  loadWhenIdle: () => void;
  /** Settles once Sentry has started and sent what was queued (or loading failed) */
  loaded: () => Promise<void>;
};

function whenBrowserIdle(load: () => void): void {
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(load, { timeout: IDLE_TIMEOUT_MS });
  } else {
    // Safari has no requestIdleCallback
    setTimeout(load, 1_000);
  }
}

export function createErrorReporter({
  options,
  load = () => import("./sentry.ts"),
  target = globalThis,
  random = Math.random,
  whenIdle = whenBrowserIdle,
}: ErrorReporterOptions): ErrorReporter {
  const enabled = Boolean(options.dsn);
  const queue: Report[] = [];
  let sentry: Sentry | undefined;
  let loading: Promise<void> | undefined;
  let router: AnyRouter | undefined;

  function report(send: Report) {
    if (!enabled) return;
    if (sentry) {
      send(sentry);
      return;
    }
    queue.push(send);
    // The first error doesn't wait for an idle moment
    void start();
  }

  function onError(event: Event) {
    if (!(event instanceof ErrorEvent)) return;
    // A script from another origin reports only a message
    const error: unknown = event.error ?? event.message;
    report(({ captureException }) =>
      captureException(error, { mechanism: { type: "onerror", handled: false } }),
    );
  }

  function onRejection(event: Event) {
    if (!(event instanceof PromiseRejectionEvent)) return;
    const reason: unknown = event.reason;
    report(({ captureException }) =>
      captureException(reason, {
        mechanism: { type: "onunhandledrejection", handled: false },
      }),
    );
  }

  function stopListening() {
    target.removeEventListener("error", onError);
    target.removeEventListener("unhandledrejection", onRejection);
  }

  function start(): Promise<void> {
    if (!enabled) return Promise.resolve();
    loading ??= load().then(
      (loaded) => {
        loaded.startSentry(options, router);
        // Sentry's own handlers catch uncaught errors from here on
        stopListening();
        sentry = loaded;
        for (const send of queue.splice(0)) send(loaded);
        if (random() < REPLAY_SAMPLE_RATE) void loaded.recordReplay().catch(() => {});
      },
      () => {
        // Offline, and Sentry wasn't fetched yet (the service worker keeps it only once it has
        // been): try again once the connection is back, keeping what's queued
        loading = undefined;
        target.addEventListener("online", () => void start(), { once: true });
      },
    );
    return loading;
  }

  return {
    listen: () => {
      if (!enabled) return;
      target.addEventListener("error", onError);
      target.addEventListener("unhandledrejection", onRejection);
    },
    reportReactError: (error, errorInfo) => {
      report(({ reactErrorHandler }) => reactErrorHandler()(error, errorInfo));
    },
    traceRouter: (created) => {
      if (sentry) sentry.traceRouter(created);
      else router = created;
    },
    loadWhenIdle: () => {
      if (enabled) whenIdle(() => void start());
    },
    loaded: () => loading ?? Promise.resolve(),
  };
}

function envString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

/** The app's error reporting, sending to Sentry when VITE_SENTRY_DSN is configured */
export const errorReporter = createErrorReporter({
  options: {
    dsn: envString(import.meta.env.VITE_SENTRY_DSN),
    environment: envString(import.meta.env.VITE_SENTRY_ENVIRONMENT) ?? import.meta.env.MODE,
    release:
      envString(import.meta.env.VITE_SENTRY_RELEASE) ?? envString(import.meta.env.VITE_BUILT_AT),
    // Sample every trace locally so verification traces always arrive; sample 10% in production.
    tracesSampleRate: import.meta.env.PROD ? 0.1 : 1.0,
    // The API is served from the same origin (/api).
    tracePropagationTargets: [/^\//],
    // Sessions are sampled for replay above (REPLAY_SAMPLE_RATE), before Replay loads; a sampled
    // session records all of it
    replaysSessionSampleRate: 1.0,
    replaysOnErrorSampleRate: 1.0,
  },
});
