// Whether and how this device gets notifications, and the reminder settings' writes: what each
// tap sends and what the person is told. Plain functions, tested with a fake PushDevice and a real
// QueryClient; useDeviceReminders hands them the browser's device and the client.
import type { QueryClient } from "@tanstack/react-query";

import { errorMessage } from "@/lib/api.ts";
import { base64UrlToBytes, type PushDevice } from "./browser-push-device.ts";
import {
  saveDevice,
  sendTestReminder,
  updateReminderSettings,
  type ReminderStatus,
} from "./reminders.api.ts";
import { reminderKeys } from "./reminders.queries.ts";

/**
 * Whether this device gets reminders, or why it can't:
 * - "needs-install": iPhone and iPad only get notifications in the app added to the Home Screen
 * - "blocked": the person denied notifications for the site, which only the browser can undo
 * - "unsupported": no Web Push here (or no service worker, as in development)
 */
export type DeviceState = "loading" | "unsupported" | "needs-install" | "blocked" | "off" | "on";

/** Where turning on starts: the install sheet, the explain-first sheet, or asking at once */
export type FirstTap = "install" | "ask" | "turn-on";

/**
 * This device's state now. A subscription made with keys the server no longer uses is dropped,
 * and one that's still good is saved again.
 */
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
    // Made with keys the server no longer uses: pushes signed with the new ones would be refused
    if (subscription && !sameKey(subscription, publicKey)) {
      await subscription.unsubscribe();
      subscription = null;
    }
    if (!subscription) return "off";
    // Tell the server again: it may have forgotten the device, and the time zone may have changed
    saved(queryClient, await saveDevice(subscription));
    return "on";
  } catch {
    return "unsupported";
  }
}

/** What tapping the switch on does */
export function firstTap(device: PushDevice, state: DeviceState): FirstTap {
  if (state === "needs-install") return "install";
  // Explained once, before the phone's own question, which can't be asked twice
  if (device.permission() === "default") return "ask";
  return "turn-on";
}

/**
 * Asks the phone, subscribes and saves the device. Returns the state that follows. A failure
 * throws an Error whose message is what the person is told, as every write below does.
 */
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
    saved(queryClient, await saveDevice(await device.subscribe(publicKey)));
    return "on";
  });
}

export function turnOff(device: PushDevice): Promise<"off"> {
  return saying("Couldn't turn notifications off.", async () => {
    await device.forget();
    return "off" as const;
  });
}

/** Which notifications: shown at once, and put back if the save fails */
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

/** The reminder time. Nothing is sent for an empty or unchanged time. */
export async function saveTime(queryClient: QueryClient, value: string): Promise<void> {
  const settings = queryClient.getQueryData<ReminderStatus>(reminderKeys.status())?.settings;
  if (!settings || !value || value === settings.remindAt) return;
  await saying("Couldn't change the time. Try again.", async () => {
    saved(queryClient, await updateReminderSettings({ remindAt: value }));
  });
}

/** Sends a test notification and says where it went */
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

/** Runs an action, turning its failure into an Error that says what to tell the person */
async function saying<T>(fallback: string, action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (err) {
    throw new Error(errorMessage(err, fallback), { cause: err });
  }
}
