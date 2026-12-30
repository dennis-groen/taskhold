import {
  addIntegration,
  captureException,
  init,
  reactErrorHandler,
  tanstackRouterBrowserTracingIntegration,
  type BrowserOptions,
} from "@sentry/react";
import type { AnyRouter } from "@tanstack/react-router";

export function startSentry(options: BrowserOptions, router: AnyRouter | undefined): void {
  init({
    ...options,
    integrations: router ? [tanstackRouterBrowserTracingIntegration(router)] : [],
  });
}

export function traceRouter(router: AnyRouter): void {
  addIntegration(tanstackRouterBrowserTracingIntegration(router));
}

export async function recordReplay(): Promise<void> {
  const { replayIntegration } = await import("./sentry-replay.ts");
  addIntegration(replayIntegration());
}

export { captureException, reactErrorHandler };
