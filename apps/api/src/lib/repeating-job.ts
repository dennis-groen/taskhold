import type { Logger } from "pino";

import { describeError } from "./wide-event.ts";

export type RepeatingJob = {
  every: Temporal.Duration;
  run: (signal: AbortSignal) => Promise<void>;
  log: Pick<Logger, "error">;
  failed: string;
};

export function startRepeating(job: RepeatingJob): () => Promise<void> {
  const stopping = new AbortController();
  let running: Promise<void> | null = null;

  const runOnce = async () => {
    try {
      await job.run(stopping.signal);
    } catch (err) {
      job.log.error({ error: describeError(err) }, job.failed);
    }
  };
  const runUnlessRunning = () => {
    if (stopping.signal.aborted) return;
    running ??= runOnce().finally(() => {
      running = null;
    });
  };

  const timer = setInterval(runUnlessRunning, job.every.total("milliseconds"));
  runUnlessRunning();
  return async () => {
    clearInterval(timer);
    stopping.abort();
    await running;
  };
}
