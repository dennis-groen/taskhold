import type { DeviceStorage } from "./device-storage.ts";
import type { LiveStream } from "./live-updates.ts";
import type { PhotoStore } from "./photo-store.ts";

export type ToastAction = { label: string; onClick: () => void };

export type Toast = {
  kind: "notice" | "action" | "failure";
  message: string;
  detail?: string;
  tone?: "info" | "error";
  action?: ToastAction;
  onClose?: () => void;
};

export type Platform = {
  fetch: (path: string, init?: RequestInit) => Promise<Response>;
  openLiveStream: (path: string) => LiveStream;
  newId: () => string;
  storage: DeviceStorage;
  photos: PhotoStore;
  shrinkPhoto: (photo: Blob) => Promise<Blob>;
  showToast: (toast: Toast) => void;
  closeNotifications: (tag: string) => Promise<void>;
  forgetPushDevice: () => Promise<void>;
};

let installed: Platform | null = null;

export function installPlatform(next: Platform): void {
  installed = next;
}

export function platform(): Platform {
  if (!installed) {
    throw new Error("Call installPlatform() first");
  }
  return installed;
}
