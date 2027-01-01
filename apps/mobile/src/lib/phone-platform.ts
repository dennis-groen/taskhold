import { memoryPhotoStore } from "@taskhold/core/lib/photo-store.ts";
import type { Platform, Toast } from "@taskhold/core/lib/platform.ts";

import { phoneLiveStream, type FollowFront } from "./phone-live-stream.ts";
import { phoneStorage, type KeyValueStore } from "./phone-storage.ts";
import { createSession, type Secrets } from "./session.ts";

export type PhoneDevice = {
  apiUrl: string;
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  secrets: Secrets;
  keyValueStore: KeyValueStore;
  newId: () => string;
  onFrontChange: FollowFront;
  showToast: (toast: Toast) => void;
};

export function createPhonePlatform(device: PhoneDevice): Platform {
  const origin = new URL(device.apiUrl).origin;
  const session = createSession(device.secrets);

  async function send(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set("origin", origin);
    const cookie = session.header();
    if (cookie) headers.set("cookie", cookie);
    const response = await device
      .fetch(`${origin}${path}`, { ...init, headers, credentials: "omit", redirect: "error" })
      .catch((cause: unknown) => {
        throw new TypeError("Couldn't reach taskhold", { cause });
      });
    session.keepFrom(response.headers.get("set-cookie"));
    return response;
  }

  return {
    fetch: send,
    openLiveStream: (path) =>
      phoneLiveStream(path, { fetch: send, onFrontChange: device.onFrontChange }),
    newId: device.newId,
    storage: phoneStorage(device.keyValueStore),
    photos: memoryPhotoStore(),
    shrinkPhoto: () => Promise.reject(new Error("The phone app can't add photos yet")),
    showToast: device.showToast,
    closeNotifications: () => Promise.resolve(),
    forgetPushDevice: () => Promise.resolve(),
  };
}
