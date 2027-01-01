import type { DeviceStorage } from "@taskhold/core/lib/device-storage.ts";

export type KeyValueStore = {
  getItemSync: (key: string) => string | null;
  setItemSync: (key: string, value: string) => void;
  removeItemSync: (key: string) => unknown;
};

export function phoneStorage(store: KeyValueStore): DeviceStorage {
  return {
    read(key) {
      try {
        return store.getItemSync(key);
      } catch {
        return null;
      }
    },
    write(key, value) {
      try {
        store.setItemSync(key, value);
        return true;
      } catch {
        return false;
      }
    },
    remove(key) {
      try {
        store.removeItemSync(key);
      } catch {
        return;
      }
    },
  };
}
