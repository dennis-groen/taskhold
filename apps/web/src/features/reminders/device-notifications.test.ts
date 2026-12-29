// Whether this device gets notifications, what turning them on does, and what the settings' writes
// send and say. A fake PushDevice stands in for the browser.
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PushDevice } from "./browser-push-device.ts";
import { deviceState, saveChoice, turnOn } from "./device-notifications.ts";
import type { ReminderStatus } from "./reminders.api.ts";
import { reminderKeys } from "./reminders.queries.ts";

const api = vi.hoisted(() => ({
  saveDevice: vi.fn<(subscription: PushSubscription) => Promise<unknown>>(),
  updateReminderSettings: vi.fn<(changes: object) => Promise<unknown>>(),
  sendTestReminder: vi.fn<() => Promise<number>>(),
}));
vi.mock("./reminders.api.ts", () => ({ ...api, fetchReminderStatus: vi.fn() }));

// "AQID" is base64url for the bytes 1, 2, 3
const KEY = "AQID";

const defaultSettings = {
  remindAt: "08:00",
  timeZone: "Europe/Amsterdam",
  dailySummary: true,
  shoppingTrips: false,
};

const status: ReminderStatus = {
  available: true,
  publicKey: KEY,
  settings: defaultSettings,
};

function subscription(key: number[] = [1, 2, 3]) {
  const unsubscribe = vi.fn(async () => true);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the fields the module reads
  const made = {
    options: { applicationServerKey: new Uint8Array(key).buffer },
    unsubscribe,
  } as unknown as PushSubscription;
  return Object.assign(made, { unsubscribed: unsubscribe });
}

function fakeDevice(overrides: Partial<PushDevice> = {}): PushDevice {
  return {
    support: async () => "ok",
    permission: () => "default",
    requestPermission: async () => "granted",
    subscription: async () => null,
    subscribe: async () => subscription(),
    forget: async () => {},
    ...overrides,
  };
}

function appClient(cached: ReminderStatus | undefined = status) {
  const queryClient = new QueryClient();
  if (cached) queryClient.setQueryData(reminderKeys.status(), cached);
  return queryClient;
}

const shown = (queryClient: QueryClient) =>
  queryClient.getQueryData<ReminderStatus>(reminderKeys.status());

beforeEach(() => {
  vi.resetAllMocks();
});

describe("deviceState", () => {
  it("is on with a subscription, which it saves again", async () => {
    const existing = subscription();
    const saved = { ...status, settings: { ...defaultSettings, remindAt: "07:30" } };
    api.saveDevice.mockResolvedValue(saved);
    const queryClient = appClient(undefined);
    const device = fakeDevice({ permission: () => "granted", subscription: async () => existing });

    expect(await deviceState(device, KEY, queryClient)).toBe("on");
    expect(api.saveDevice).toHaveBeenCalledWith(existing);
    expect(shown(queryClient)).toEqual(saved);
  });

  it("drops a subscription made with old keys and reads as off", async () => {
    const old = subscription([9, 9, 9]);
    const device = fakeDevice({ permission: () => "granted", subscription: async () => old });

    expect(await deviceState(device, KEY, appClient())).toBe("off");
    expect(old.unsubscribed).toHaveBeenCalled();
    expect(api.saveDevice).not.toHaveBeenCalled();
  });

  it("is unsupported when the browser fails", async () => {
    const device = fakeDevice({ subscription: () => Promise.reject(new Error("broken")) });
    expect(await deviceState(device, KEY, appClient())).toBe("unsupported");
  });
});

describe("turnOn", () => {
  it("subscribes, saves the device and is on", async () => {
    const made = subscription();
    const subscribe = vi.fn(async () => made);
    api.saveDevice.mockResolvedValue(status);
    const queryClient = appClient(undefined);

    expect(await turnOn(fakeDevice({ subscribe }), KEY, queryClient)).toBe("on");
    expect(subscribe).toHaveBeenCalledWith(KEY);
    expect(api.saveDevice).toHaveBeenCalledWith(made);
    expect(shown(queryClient)).toEqual(status);
  });
});

describe("saveChoice", () => {
  it("shows the change at once and keeps what the server answers", async () => {
    const queryClient = appClient();
    const answer = { ...status, settings: { ...defaultSettings, shoppingTrips: true } };
    let answered!: (value: unknown) => void;
    api.updateReminderSettings.mockReturnValue(new Promise((resolve) => (answered = resolve)));

    const saving = saveChoice(queryClient, { shoppingTrips: true });
    expect(shown(queryClient)?.settings?.shoppingTrips).toBe(true);
    answered(answer);
    await saving;

    expect(api.updateReminderSettings).toHaveBeenCalledWith({ shoppingTrips: true });
    expect(shown(queryClient)).toEqual(answer);
  });

  it("puts it back and says so when the save fails", async () => {
    const queryClient = appClient();
    api.updateReminderSettings.mockRejectedValue(new Error("offline"));

    await expect(saveChoice(queryClient, { dailySummary: false })).rejects.toThrow(
      "Couldn't save that. Try again.",
    );
    expect(shown(queryClient)).toEqual(status);
  });
});
