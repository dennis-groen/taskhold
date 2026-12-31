import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PushDevice } from "./browser-push-device.ts";
import { dismissOffer, offerDismissed } from "@taskhold/core/features/reminders/offer-dismissed.ts";
import { deviceOffer, offersReminders } from "./reminder-offer.ts";

const storage = vi.hoisted(() => new Map<string, string>());
vi.mock("@taskhold/core/lib/device-storage.ts", () => ({
  readStorage: (key: string) => storage.get(key) ?? null,
  writeStorage: (key: string, value: string) => storage.set(key, value),
}));

beforeEach(() => storage.clear());

const subscribed: PushSubscription = {
  endpoint: "https://push.example/this-device",
  expirationTime: null,
  options: { applicationServerKey: null, userVisibleOnly: true },
  getKey: () => null,
  toJSON: () => ({}),
  unsubscribe: async () => true,
};

function device(overrides: Partial<PushDevice> = {}): PushDevice {
  return {
    support: async () => "ok",
    permission: () => "default",
    requestPermission: async () => "granted",
    subscription: async () => null,
    subscribe: async () => subscribed,
    forget: async () => {},
    ...overrides,
  };
}

describe("what this device can be offered", () => {
  it("asks where notifications are possible and off, and helps an iPhone install first", async () => {
    expect(await deviceOffer(device())).toBe("ask");
    expect(await deviceOffer(device({ support: async () => "needs-install" }))).toBe("install");
  });

  it("is nothing where they're on, blocked or impossible, or the browser fails", async () => {
    const offers = await Promise.all(
      [
        device({ subscription: async () => subscribed }),
        device({ permission: () => "denied" }),
        device({ support: async () => "unsupported" }),
        device({ subscription: () => Promise.reject(new Error("no push here")) }),
      ].map(deviceOffer),
    );
    expect(offers).toEqual([null, null, null, null]);
  });
});

describe("whether Chores offers reminders", () => {
  const settings = {
    remindAt: "08:00",
    timeZone: "Europe/Amsterdam",
    dailySummary: true,
    shoppingTrips: true,
  };
  const status = { available: true, publicKey: "AQID", settings: null };
  const chore = { done: false, dueOn: "2026-11-09", assignee: null };
  const sam = { id: "sam" };
  const asked = { dismissed: false, chores: [chore], viewerId: "sam", status };

  it("does once there's a chore with a date that they'd be reminded about", () => {
    const offers = (chores: (typeof chore | { assignee: { id: string } })[]) =>
      offersReminders({ ...asked, chores: chores.map((one) => ({ ...chore, ...one })) });
    expect(offers([chore])).toBe(true);
    expect(offers([{ ...chore, assignee: sam }])).toBe(true);
    expect(offers([])).toBe(false);
    expect(offers([{ ...chore, assignee: { id: "alex" } }])).toBe(false);
    expect(offersReminders({ ...asked, chores: [{ ...chore, dueOn: null }] })).toBe(false);
    expect(offersReminders({ ...asked, chores: [{ ...chore, done: true }] })).toBe(false);
  });

  it("doesn't where the server can't send any, or before it's known", () => {
    expect(offersReminders({ ...asked, status: { ...status, available: false } })).toBe(false);
    expect(offersReminders({ ...asked, status: undefined })).toBe(false);
  });

  it("does on a second phone, but not for someone who turned the daily reminder off", () => {
    expect(offersReminders({ ...asked, status: { ...status, settings } })).toBe(true);
    const off = { ...status, settings: { ...settings, dailySummary: false } };
    expect(offersReminders({ ...asked, status: off })).toBe(false);
  });

  it("stops on this device once they've said not now", () => {
    expect(offerDismissed()).toBe(false);
    dismissOffer();
    expect(offerDismissed()).toBe(true);
    expect(offersReminders({ ...asked, dismissed: offerDismissed() })).toBe(false);
  });
});
