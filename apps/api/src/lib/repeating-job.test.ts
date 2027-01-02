import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { startRepeating } from "./repeating-job.ts";
import { describeError } from "./wide-event.ts";

const every = Temporal.Duration.from({ minutes: 1 });
const minute = 60_000;

type Run = { signal: AbortSignal; finish: () => void; fail: (err: unknown) => void };

function fakeJob() {
  const runs: Run[] = [];
  const log = { error: vi.fn() };
  const run = vi.fn(
    (signal: AbortSignal) =>
      new Promise<void>((resolve, reject) => {
        runs.push({ signal, finish: resolve, fail: reject });
      }),
  );
  return { runs, log, job: { every, run, log, failed: "Doing the job failed" } };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("startRepeating", () => {
  it("runs once straight away, then once every interval", async () => {
    const run = vi.fn(async () => {});
    const stop = startRepeating({ every, run, log: { error: vi.fn() }, failed: "Failed" });
    expect(run).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(3 * minute);
    expect(run).toHaveBeenCalledTimes(4);
    await stop();
  });

  it("skips ticks while a run is still going, and runs on the first tick after it settles", async () => {
    const { runs, job } = fakeJob();
    const stop = startRepeating(job);

    await vi.advanceTimersByTimeAsync(3 * minute);
    expect(job.run).toHaveBeenCalledTimes(1);

    runs[0]?.finish();
    await vi.advanceTimersByTimeAsync(minute);
    expect(job.run).toHaveBeenCalledTimes(2);

    runs[1]?.finish();
    await stop();
  });

  it("logs a run that fails with its message, and runs again on the next tick", async () => {
    const { runs, log, job } = fakeJob();
    const stop = startRepeating(job);
    const err = new Error("The database is down");

    runs[0]?.fail(err);
    await vi.advanceTimersByTimeAsync(0);
    expect(log.error).toHaveBeenCalledWith({ error: describeError(err) }, "Doing the job failed");

    await vi.advanceTimersByTimeAsync(minute);
    expect(job.run).toHaveBeenCalledTimes(2);

    runs[1]?.finish();
    await stop();
  });

  it("logs a run that throws before it returns a promise", async () => {
    const log = { error: vi.fn() };
    const err = new Error("Thrown at once");
    const run = vi.fn((): Promise<void> => {
      throw err;
    });
    const stop = startRepeating({ every, run, log, failed: "Failed" });

    await vi.advanceTimersByTimeAsync(minute);
    expect(log.error).toHaveBeenCalledWith({ error: describeError(err) }, "Failed");
    expect(run).toHaveBeenCalledTimes(2);
    await stop();
  });

  it("aborts the run in flight on stop, and waits until it settles", async () => {
    const { runs, job } = fakeJob();
    const stop = startRepeating(job);

    let stopped = false;
    const stopping = stop().then(() => {
      stopped = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(runs[0]?.signal.aborted).toBe(true);
    expect(stopped).toBe(false);

    runs[0]?.finish();
    await stopping;
    expect(stopped).toBe(true);
  });

  it("stops at once when nothing is running", async () => {
    const run = vi.fn(async () => {});
    const stop = startRepeating({ every, run, log: { error: vi.fn() }, failed: "Failed" });
    await vi.advanceTimersByTimeAsync(0);

    await expect(stop()).resolves.toBeUndefined();
  });

  it("starts no run after stop, however much time passes", async () => {
    const run = vi.fn(async () => {});
    const stop = startRepeating({ every, run, log: { error: vi.fn() }, failed: "Failed" });
    await vi.advanceTimersByTimeAsync(0);

    await stop();
    await vi.advanceTimersByTimeAsync(10 * minute);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("stops without rejecting when the run in flight fails", async () => {
    const { runs, log, job } = fakeJob();
    const stop = startRepeating(job);

    const stopping = stop();
    runs[0]?.fail(new Error("Aborted"));

    await expect(stopping).resolves.toBeUndefined();
    expect(log.error).toHaveBeenCalledTimes(1);
  });
});
