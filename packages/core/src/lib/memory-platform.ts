import { memoryStorage } from "./device-storage.ts";
import { memoryPhotoStore } from "./photo-store.ts";
import type { Platform } from "./platform.ts";

export function memoryPlatform(overrides: Partial<Platform> = {}): Platform {
  let ids = 0;
  return {
    fetch: (path) => Promise.reject(new TypeError(`No network in this platform: ${path}`)),
    openLiveStream: () => ({
      onMessage: () => {},
      onError: () => {},
      isClosed: () => false,
      close: () => {},
    }),
    newId: () => {
      ids += 1;
      return `00000000-0000-4000-9000-${String(ids).padStart(12, "0")}`;
    },
    storage: memoryStorage(),
    photos: memoryPhotoStore(),
    shrinkPhoto: (photo) => Promise.resolve(photo),
    showToast: () => {},
    closeNotifications: () => Promise.resolve(),
    forgetPushDevice: () => Promise.resolve(),
    ...overrides,
  };
}
