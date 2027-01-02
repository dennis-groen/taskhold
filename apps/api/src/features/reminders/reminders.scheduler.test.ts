import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { startReminders } from "./reminders.scheduler.ts";
import { sendDueReminders } from "./reminders.service.ts";

const push = vi.hoisted(() => ({ pushConfigured: true }));
vi.mock("../../lib/push.ts", () => push);
vi.mock("./reminders.service.ts", () => ({ sendDueReminders: vi.fn() }));

const nothingSent = { people: 0, notifications: 0, failed: 0 };

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(sendDueReminders).mockReset();
  vi.mocked(sendDueReminders).mockResolvedValue(nothingSent);
  push.pushConfigured = true;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the reminder scheduler", () => {
  it("hands the stop signal to what it's sending", async () => {
    const stop = startReminders();
    const signal = vi.mocked(sendDueReminders).mock.calls[0]?.[1]?.signal;
    expect(signal?.aborted).toBe(false);

    await stop();
    expect(signal?.aborted).toBe(true);
  });

  it("sends nothing when push isn't set up", async () => {
    push.pushConfigured = false;

    const stop = startReminders();
    await vi.advanceTimersByTimeAsync(180_000);
    expect(sendDueReminders).not.toHaveBeenCalled();
    await stop();
  });
});
