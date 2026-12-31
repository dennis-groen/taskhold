import { platform } from "./platform.ts";

export type DeviceStorage = {
  read: (key: string) => string | null;
  write: (key: string, value: string) => boolean;
  remove: (key: string) => void;
};

export function memoryStorage(): DeviceStorage {
  const items = new Map<string, string>();
  return {
    read: (key) => items.get(key) ?? null,
    write: (key, value) => {
      items.set(key, value);
      return true;
    },
    remove: (key) => void items.delete(key),
  };
}

export function readStorage(key: string): string | null {
  return platform().storage.read(key);
}

export function writeStorage(key: string, value: string): boolean {
  return platform().storage.write(key, value);
}

export function removeStorage(key: string): void {
  platform().storage.remove(key);
}
