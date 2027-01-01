import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { startReminders } from "./reminders.scheduler.ts";
import { sendDueReminders } from "./reminders.service.ts";

vi.mock("../../lib/push.ts", () => ({ pushConfigured: true }));
vi.mock("./reminders.service.ts", () => ({ sendDueReminders: vi.fn() }));

const nothingSent = { people: 0, notifications: 0, failed: 0 };

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(sendDueReminders).mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the reminder scheduler", () => {
  it("doesn't start a run while the last one is still going", async () => {
    const finish: ((result: typeof nothingSent) => void)[] = [];
    vi.mocked(sendDueReminders)
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finish.push(resolve);
        }),
      )
      .mockResolvedValue(nothingSent);

    const stop = startReminders();
    await vi.advanceTimersByTimeAsync(180_000);
    expect(sendDueReminders).toHaveBeenCalledTimes(1);

    finish[0]?.(nothingSent);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sendDueReminders).toHaveBeenCalledTimes(2);
    await stop();
  });

  it("carries on after a run that throws", async () => {
    vi.mocked(sendDueReminders).mockRejectedValueOnce(new Error("The database is down"));
    vi.mocked(sendDueReminders).mockResolvedValue(nothingSent);

    const stop = startReminders();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sendDueReminders).toHaveBeenCalledTimes(2);
    await stop();
  });

  it("waits for what it's sending when the server stops, and tells it to start no more", async () => {
    const finish: ((result: typeof nothingSent) => void)[] = [];
    vi.mocked(sendDueReminders).mockReturnValueOnce(
      new Promise((resolve) => {
        finish.push(resolve);
      }),
    );

    const stop = startReminders();
    let stopped = false;
    const stopping = stop().then(() => (stopped = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(vi.mocked(sendDueReminders).mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
    expect(stopped).toBe(false);

    finish[0]?.(nothingSent);
    await stopping;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(sendDueReminders).toHaveBeenCalledTimes(1);
  });
});
