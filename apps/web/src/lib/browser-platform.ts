import type { Platform } from "@taskhold/core/lib/platform.ts";

import { browserLiveStream } from "./browser-live-stream.ts";
import { browserPhotoStore } from "./browser-photo-store.ts";
import { browserStorage } from "./browser-storage.ts";
import { closeNotifications, forgetPushDevice } from "./push-device.ts";
import { shrinkImage } from "./shrink-image.ts";
import { showToast } from "./toasts.ts";

export const browserPlatform: Platform = {
  fetch: (path, init) => fetch(path, init),
  openLiveStream: browserLiveStream,
  newId: () => crypto.randomUUID(),
  storage: browserStorage,
  photos: browserPhotoStore,
  shrinkPhoto: shrinkImage,
  showToast,
  closeNotifications,
  forgetPushDevice,
};
