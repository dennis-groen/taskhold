// This browser's Web Push subscription, which chore reminders use. Shared, so signing out can
// remove it: whoever signs in next on this device shouldn't get someone else's reminders.
import { api, parseResponse } from "./api.ts";

/**
 * What the reminders feature needs from a device's push: whether it can get notifications at all,
 * the permission, and its subscription. The browser implements it below; tests use a fake.
 * - "needs-install": iPhone and iPad only get notifications in the app added to the Home Screen
 * - "unsupported": no Web Push here (or no service worker, as in development)
 */
export interface PushDevice {
  support(): Promise<"unsupported" | "needs-install" | "ok">;
  permission(): NotificationPermission;
  requestPermission(): Promise<NotificationPermission>;
  subscription(): Promise<PushSubscription | null>;
  /** Subscribes with the server's public key (base64url), as the push service signs with it */
  subscribe(publicKey: string): Promise<PushSubscription>;
  /** Stops reminders on this device. Never throws: signing out mustn't fail because of it. */
  forget(): Promise<void>;
}

export const browserPushDevice: PushDevice = {
  async support() {
    if (isAppleMobile() && !isInstalled()) return "needs-install";
    return (await pushRegistration()) ? "ok" : "unsupported";
  },
  permission: () => Notification.permission,
  requestPermission: () => Notification.requestPermission(),
  subscription: currentPushSubscription,
  async subscribe(publicKey) {
    const registration = await pushRegistration();
    if (!registration) throw new Error("This browser can't get notifications.");
    return registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64UrlToBytes(publicKey),
    });
  },
  async forget() {
    try {
      const subscription = await currentPushSubscription();
      if (!subscription) return;
      // Unsubscribing the browser first is what guarantees nothing more arrives here. If the
      // server still holds the device (this fails, or a sync was in flight), the push service
      // refuses the next message and the server forgets the device then.
      await subscription.unsubscribe();
      // Fails once the account is gone, which removed the device on the server already
      await parseResponse(
        api.reminders.subscription.$delete({ json: { endpoint: subscription.endpoint } }),
      ).catch(() => {});
    } catch {
      // Nothing more to do
    }
  },
};

/** Stops reminders on this device. Never throws: signing out mustn't fail because of it. */
export function forgetPushDevice(): Promise<void> {
  return browserPushDevice.forget();
}

/** This device's push endpoint, for telling the server which device this is. None when it gets none. */
export async function pushEndpointHere(): Promise<string | undefined> {
  try {
    return (await currentPushSubscription())?.endpoint;
  } catch {
    return undefined;
  }
}

/**
 * Takes this device's notifications with `tag` off the screen, once what they say is dealt with or
 * on screen. Never throws: there may be no service worker, or nothing to close.
 */
export async function closeNotifications(tag: string): Promise<void> {
  try {
    const registration = await pushRegistration();
    const shown = (await registration?.getNotifications({ tag })) ?? [];
    for (const notification of shown) notification.close();
  } catch {
    // Nothing shown here to close
  }
}

/** The service worker that receives pushes, or null when this browser can't get them */
async function pushRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  ) {
    return null;
  }
  // Undefined in development, where there's no service worker
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

async function currentPushSubscription(): Promise<PushSubscription | null> {
  const registration = await pushRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/** Decodes the server's public key, which it sends as base64url */
export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function isAppleMobile(): boolean {
  // iPadOS reports itself as a Mac, but Macs have no touch screen
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1)
  );
}

function isInstalled(): boolean {
  return (
    matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && navigator.standalone === true)
  );
}
