import { currentPushSubscription, forgetPushDevice, pushRegistration } from "@/lib/push-device.ts";

export interface PushDevice {
  support(): Promise<"unsupported" | "needs-install" | "ok">;
  permission(): NotificationPermission;
  requestPermission(): Promise<NotificationPermission>;
  subscription(): Promise<PushSubscription | null>;
  subscribe(publicKey: string): Promise<PushSubscription>;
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

export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function isAppleMobile(): boolean {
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
