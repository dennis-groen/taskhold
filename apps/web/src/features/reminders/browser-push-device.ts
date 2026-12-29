// What the reminders settings need from a device's push, and the browser's own. What signing out
// needs too is in lib/push-device.ts.
import { currentPushSubscription, forgetPushDevice, pushRegistration } from "@/lib/push-device.ts";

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
  forget: forgetPushDevice,
};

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
