// Sentry itself. Only instrument.ts loads this, with a dynamic import after the first paint (or at
// the first error), so none of it is in the chunk that has to arrive before the app can draw.
import {
  addIntegration,
  captureException,
  init,
  reactErrorHandler,
  tanstackRouterBrowserTracingIntegration,
  type BrowserOptions,
} from "@sentry/react";
import type { AnyRouter } from "@tanstack/react-router";

/** Starts Sentry, tracing page loads and navigations through `router` when it exists yet */
export function startSentry(options: BrowserOptions, router: AnyRouter | undefined): void {
  init({
    ...options,
    integrations: router ? [tanstackRouterBrowserTracingIntegration(router)] : [],
  });
}

/** Traces navigations through a router created after Sentry started (an error came first) */
export function traceRouter(router: AnyRouter): void {
  addIntegration(tanstackRouterBrowserTracingIntegration(router));
}

/** Records this session's replay. Replay is its own chunk, loaded only for a sampled session. */
export async function recordReplay(): Promise<void> {
  const { replayIntegration } = await import("./sentry-replay.ts");
  addIntegration(replayIntegration());
}

export { captureException, reactErrorHandler };
