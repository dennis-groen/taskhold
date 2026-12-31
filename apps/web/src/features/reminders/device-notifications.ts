import type { QueryClient } from "@tanstack/react-query";

import { errorMessage } from "@taskhold/core/lib/api.ts";
import { base64UrlToBytes, type PushDevice } from "./browser-push-device.ts";
import {
  saveDevice,
  sendTestReminder,
  updateReminderSettings,
  type ReminderStatus,
} from "@taskhold/core/features/reminders/reminders.api.ts";
import { dismissOffer } from "@taskhold/core/features/reminders/offer-dismissed.ts";
import { reminderKeys } from "@taskhold/core/features/reminders/reminders.queries.ts";

export type DeviceState = "loading" | "unsupported" | "needs-install" | "blocked" | "off" | "on";

export type FirstTap = "install" | "ask" | "turn-on";

export async function deviceState(
  device: PushDevice,
  publicKey: string | null,
  queryClient: QueryClient,
): Promise<Exclude<DeviceState, "loading">> {
  try {
    const support = await device.support();
    if (support !== "ok") return support;
    if (!publicKey) return "unsupported";
    if (device.permission() === "denied") return "blocked";

    let subscription = await device.subscription();
    if (subscription && !sameKey(subscription, publicKey)) {
      await subscription.unsubscribe();
      subscription = null;
    }
    if (!subscription) return "off";
    saved(queryClient, await saveDevice(subscription));
    return "on";
  } catch {
    return "unsupported";
  }
}

export function firstTap(device: PushDevice, state: DeviceState): FirstTap {
  if (state === "needs-install") return "install";
  if (device.permission() === "default") return "ask";
  return "turn-on";
}

export function turnOn(
  device: PushDevice,
  publicKey: string | null,
  queryClient: QueryClient,
): Promise<DeviceState> {
  return saying("Couldn't turn notifications on. Try again.", async () => {
    if (!publicKey || (await device.support()) !== "ok") return "unsupported";
    if ((await device.requestPermission()) !== "granted") {
      return device.permission() === "denied" ? "blocked" : "off";
    }
    const subscription = await device.subscribe(publicKey);
    try {
      saved(queryClient, await saveDevice(subscription));
    } catch (err) {
      await subscription.unsubscribe().catch(() => false);
      throw err;
    }
    return "on";
  });
}

export function turnOff(device: PushDevice): Promise<"off"> {
  return saying("Couldn't turn notifications off.", async () => {
    await device.forget();
    dismissOffer();
    return "off" as const;
  });
}

export function saveChoice(
  queryClient: QueryClient,
  changes: { dailySummary: boolean } | { shoppingTrips: boolean },
): Promise<void> {
  const key = reminderKeys.status();
  const before = queryClient.getQueryData<ReminderStatus>(key);
  queryClient.setQueryData<ReminderStatus>(key, (status) =>
    status?.settings ? { ...status, settings: { ...status.settings, ...changes } } : status,
  );
  return saying("Couldn't save that. Try again.", async () => {
    try {
      saved(queryClient, await updateReminderSettings(changes));
    } catch (err) {
      queryClient.setQueryData(key, before);
      throw err;
    }
  });
}

export async function saveTime(queryClient: QueryClient, value: string): Promise<void> {
  const settings = queryClient.getQueryData<ReminderStatus>(reminderKeys.status())?.settings;
  if (!settings || !value || value === settings.remindAt) return;
  await saying("Couldn't change the time. Try again.", async () => {
    saved(queryClient, await updateReminderSettings({ remindAt: value }));
  });
}

export function sendTest(): Promise<string> {
  return saying("Couldn't send a test. Try again.", async () => {
    const sent = await sendTestReminder();
    if (sent === 0) return "Nothing arrived. Turn the reminder off and on again.";
    return `Sent to ${sent === 1 ? "1 phone" : `${sent} phones`}`;
  });
}

function sameKey(subscription: PushSubscription, publicKey: string): boolean {
  const current = subscription.options.applicationServerKey;
  if (!current) return false;
  const expected = base64UrlToBytes(publicKey);
  const actual = new Uint8Array(current);
  return actual.length === expected.length && actual.every((byte, i) => byte === expected[i]);
}

function saved(queryClient: QueryClient, status: ReminderStatus) {
  queryClient.setQueryData(reminderKeys.status(), status);
}

async function saying<T>(fallback: string, action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (err) {
    throw new Error(errorMessage(err, fallback), { cause: err });
  }
}
