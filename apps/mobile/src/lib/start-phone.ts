import { saveOfflineCacheNow } from "@taskhold/core/lib/offline-cache.ts";
import { installPlatform } from "@taskhold/core/lib/platform.ts";
import { randomUUID } from "expo-crypto";
import { addNetworkStateListener, getNetworkStateAsync } from "expo-network";
import { deleteItemAsync, getItem, setItem } from "expo-secure-store";
import Storage from "expo-sqlite/kv-store";

import { API_URL } from "./api-url.ts";
import { followFront } from "./app-front.ts";
import { followPhone } from "./follow-phone.ts";
import { createPhonePlatform } from "./phone-platform.ts";
import { sessionRefused } from "./refused-session.ts";
import { toasts } from "./toasts.ts";

const SESSION_KEY = "taskhold.session";

installPlatform(
  createPhonePlatform({
    apiUrl: API_URL,
    fetch: (url, init) => fetch(url, init),
    secrets: {
      read: () => getItem(SESSION_KEY),
      write: (value) => setItem(SESSION_KEY, value),
      remove: () => void deleteItemAsync(SESSION_KEY).catch(() => {}),
    },
    keyValueStore: Storage,
    newId: randomUUID,
    onFrontChange: followFront,
    onRefused: sessionRefused,
    showToast: toasts.show,
  }),
);

followPhone({
  isConnected: async () => (await getNetworkStateAsync()).isConnected,
  onConnectedChange: (listener) => {
    const subscription = addNetworkStateListener(({ isConnected }) => listener(isConnected));
    return () => subscription.remove();
  },
  onFrontChange: followFront,
  save: saveOfflineCacheNow,
});
