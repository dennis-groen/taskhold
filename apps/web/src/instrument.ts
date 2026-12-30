import type { BrowserOptions } from "@sentry/react";
import type { AnyRouter } from "@tanstack/react-router";
import type { ErrorInfo } from "react";

type Sentry = typeof import("./sentry.ts");
type Report = (sentry: Sentry) => void;

const REPLAY_SAMPLE_RATE = 0.1;
const IDLE_TIMEOUT_MS = 10_000;

type ErrorReporterOptions = {
  options: BrowserOptions;
  load?: () => Promise<Sentry>;
  target?: EventTarget;
  random?: () => number;
  whenIdle?: (load: () => void) => void;
};

export type ErrorReporter = {
  listen: () => void;
  reportReactError: (error: unknown, errorInfo: ErrorInfo) => void;
  traceRouter: (router: AnyRouter) => void;
  loadWhenIdle: () => void;
  loaded: () => Promise<void>;
};

function whenBrowserIdle(load: () => void): void {
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(load, { timeout: IDLE_TIMEOUT_MS });
  } else {
    // https://bugs.webkit.org/show_bug.cgi?id=164193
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
    void start();
  }

  function onError(event: Event) {
    if (!(event instanceof ErrorEvent)) return;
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
        stopListening();
        sentry = loaded;
        for (const send of queue.splice(0)) send(loaded);
        if (random() < REPLAY_SAMPLE_RATE) void loaded.recordReplay().catch(() => {});
      },
      () => {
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

export const errorReporter = createErrorReporter({
  options: {
    dsn: envString(import.meta.env.VITE_SENTRY_DSN),
    environment: envString(import.meta.env.VITE_SENTRY_ENVIRONMENT) ?? import.meta.env.MODE,
    release:
      envString(import.meta.env.VITE_SENTRY_RELEASE) ?? envString(import.meta.env.VITE_BUILT_AT),
    tracesSampleRate: import.meta.env.PROD ? 0.1 : 1.0,
    tracePropagationTargets: [/^\//],
    replaysSessionSampleRate: 1.0,
    replaysOnErrorSampleRate: 1.0,
  },
});
