import type { ErrorEvent as SentryEvent } from "@sentry/react";
import { createRootRoute, createRouter } from "@tanstack/react-router";
import { describe, expect, it, vi } from "vitest";

import { createErrorReporter } from "./instrument.ts";

type Sentry = typeof import("./sentry.ts");

/** A load that waits until the test lets it finish, like a slow connection */
function heldLoad(load: () => Promise<Sentry> = () => import("./sentry.ts")) {
  let release!: () => void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const fn = vi.fn(async () => {
    await released;
    return load();
  });
  return { load: fn, release };
}

/** A stand-in for sentry.ts that records what reaches it */
function fakeSentry() {
  return {
    startSentry: vi.fn(),
    traceRouter: vi.fn(),
    recordReplay: vi.fn(async () => {}),
    captureException: vi.fn(() => ""),
    reactErrorHandler: vi.fn(() => vi.fn()),
  } satisfies Sentry;
}

const options = { dsn: "https://public@o0.ingest.sentry.io/0" };
// Uncaught errors arrive here instead of on window, which the test runner watches for its own
const uncaught = () => new EventTarget();
const never = () => {};

describe("errors before Sentry has loaded", () => {
  it("are queued and reach the real Sentry once it arrives", async () => {
    const sent: SentryEvent[] = [];
    const target = uncaught();
    const { load, release } = heldLoad();
    const reporter = createErrorReporter({
      // No default integrations: nothing of Sentry's own watches the page or sends sessions. Nor
      // anything over the network, not even its report of the events beforeSend dropped.
      options: {
        ...options,
        defaultIntegrations: false,
        sendClientReports: false,
        transport: () => ({ send: async () => ({}), flush: async () => true }),
        beforeSend: (event) => {
          sent.push(event);
          return null;
        },
      },
      load,
      target,
      random: () => 1,
      whenIdle: never,
    });
    reporter.listen();

    target.dispatchEvent(
      new ErrorEvent("error", { error: new Error("Thrown while loading"), message: "Thrown" }),
    );
    target.dispatchEvent(
      new PromiseRejectionEvent("unhandledrejection", {
        promise: Promise.resolve(),
        reason: new Error("Rejected while loading"),
      }),
    );
    reporter.reportReactError(new Error("Render failed"), { componentStack: "\n    at Page" });

    // The first error starts loading Sentry; nothing can be sent before it's there
    expect(load).toHaveBeenCalledOnce();
    await Promise.resolve();
    expect(sent).toEqual([]);

    release();
    await reporter.loaded();

    expect(sent.map((event) => event.exception?.values?.[0]?.value)).toEqual([
      "Thrown while loading",
      "Rejected while loading",
      "Render failed",
    ]);
    expect(sent.map((event) => event.exception?.values?.[0]?.mechanism?.handled)).toEqual([
      false,
      false,
      false,
    ]);
  });

  it("go straight to Sentry once it has loaded, not through the queue", async () => {
    const sentry = fakeSentry();
    const target = uncaught();
    const reporter = createErrorReporter({
      options,
      load: async () => sentry,
      target,
      random: () => 1,
      whenIdle: (load) => load(),
    });
    reporter.listen();
    reporter.loadWhenIdle();
    await reporter.loaded();

    // Sentry's own handlers watch for uncaught errors from now on
    target.dispatchEvent(new ErrorEvent("error", { error: new Error("Later") }));
    expect(sentry.captureException).not.toHaveBeenCalled();
    reporter.reportReactError(new Error("Render failed"), { componentStack: "" });
    expect(sentry.reactErrorHandler).toHaveBeenCalledOnce();
  });

  it("stay queued when loading fails offline, and are sent once the connection is back", async () => {
    const sentry = fakeSentry();
    const target = uncaught();
    const load = vi
      .fn<() => Promise<Sentry>>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch dynamically imported module"))
      .mockResolvedValue(sentry);
    const reporter = createErrorReporter({ options, load, target, whenIdle: never });
    reporter.listen();

    target.dispatchEvent(new ErrorEvent("error", { error: new Error("Offline") }));
    await reporter.loaded();
    expect(sentry.captureException).not.toHaveBeenCalled();

    target.dispatchEvent(new Event("online"));
    await reporter.loaded();
    expect(load).toHaveBeenCalledTimes(2);
    expect(sentry.captureException).toHaveBeenCalledWith(
      new Error("Offline"),
      expect.objectContaining({ mechanism: { type: "onerror", handled: false } }),
    );
  });
});

describe("loading Sentry", () => {
  it("waits for the browser to be idle when nothing has gone wrong", async () => {
    const sentry = fakeSentry();
    let idle: (() => void) | undefined;
    const load = vi.fn(async () => sentry);
    const reporter = createErrorReporter({
      options,
      load,
      target: uncaught(),
      whenIdle: (run) => {
        idle = run;
      },
    });
    reporter.loadWhenIdle();
    expect(load).not.toHaveBeenCalled();

    idle?.();
    await reporter.loaded();
    expect(sentry.startSentry).toHaveBeenCalledOnce();
  });

  it("loads nothing without a DSN", async () => {
    const load = vi.fn(async () => fakeSentry());
    const target = uncaught();
    const reporter = createErrorReporter({
      options: {},
      load,
      target,
      whenIdle: (run) => run(),
    });
    reporter.listen();
    reporter.loadWhenIdle();
    target.dispatchEvent(new ErrorEvent("error", { error: new Error("Nobody hears this") }));
    await reporter.loaded();
    expect(load).not.toHaveBeenCalled();
  });

  it.each([
    [0.05, true],
    [0.1, false],
    [0.9, false],
  ])("with a draw of %d, records the session's replay: %s", async (draw, recorded) => {
    const sentry = fakeSentry();
    const reporter = createErrorReporter({
      options,
      load: async () => sentry,
      target: uncaught(),
      random: () => draw,
      whenIdle: (run) => run(),
    });
    reporter.loadWhenIdle();
    await reporter.loaded();
    expect(sentry.recordReplay).toHaveBeenCalledTimes(recorded ? 1 : 0);
  });

  it("traces the router, whether it was created before Sentry loaded or after", async () => {
    const early = fakeSentry();
    const before = createErrorReporter({
      options,
      load: async () => early,
      target: uncaught(),
      whenIdle: (run) => run(),
    });
    const router = createRouter({ routeTree: createRootRoute() });
    before.traceRouter(router);
    before.loadWhenIdle();
    await before.loaded();
    expect(early.startSentry).toHaveBeenCalledWith(options, router);

    const late = fakeSentry();
    const after = createErrorReporter({
      options,
      load: async () => late,
      target: uncaught(),
      whenIdle: (run) => run(),
    });
    after.loadWhenIdle();
    await after.loaded();
    after.traceRouter(router);
    expect(late.startSentry).toHaveBeenCalledWith(options, undefined);
    expect(late.traceRouter).toHaveBeenCalledWith(router);
  });
});
