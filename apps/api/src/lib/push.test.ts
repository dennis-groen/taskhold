import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sendPush } from "./push.ts";

const webPush = vi.hoisted(() => {
  class WebPushError extends Error {
    statusCode: number;
    constructor(message: string, statusCode: number) {
      super(message);
      this.statusCode = statusCode;
    }
  }
  return { WebPushError, sendNotification: vi.fn(), setVapidDetails: vi.fn() };
});
vi.mock("web-push", () => webPush);

const device = {
  endpoint: "https://fcm.googleapis.com/fcm/send/abc",
  p256dh: "key",
  auth: "secret",
};
const message = { title: "1 chore today", body: "Bins", url: "/chores", tag: "chore-reminder" };

beforeEach(() => {
  webPush.sendNotification.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("sending a push message", () => {
  it.each([404, 410])("says gone when the push service answers %i", async (statusCode) => {
    webPush.sendNotification.mockRejectedValue(new webPush.WebPushError("Gone", statusCode));
    expect(await sendPush(device, message)).toBe("gone");
  });

  it.each([400, 401, 403, 413])(
    "says refused when the push service answers %i, which it would again",
    async (statusCode) => {
      webPush.sendNotification.mockRejectedValue(new webPush.WebPushError("No", statusCode));
      expect(await sendPush(device, message)).toBe("refused");
    },
  );

  it.each([408, 429, 500, 503])("says failed when it answers %i", async (statusCode) => {
    webPush.sendNotification.mockRejectedValue(new webPush.WebPushError("Busy", statusCode));
    expect(await sendPush(device, message)).toBe("failed");
  });

  it("says failed when there's no answer at all", async () => {
    webPush.sendNotification.mockRejectedValue(new Error("socket hang up"));
    expect(await sendPush(device, message)).toBe("failed");
  });

  it("gives up after 20 seconds on a push service that never answers", async () => {
    vi.useFakeTimers();
    webPush.sendNotification.mockReturnValue(new Promise(() => {}));

    const result = sendPush(device, message);
    await vi.advanceTimersByTimeAsync(19_000);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await result).toBe("failed");
  });
});
