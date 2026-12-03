// The one module that touches localStorage. Browsers in private mode or with full storage can
// throw on any Storage call; callers get null / false instead of crashing.

/** Reads a value kept on this device, or null if missing or storage is unavailable */
export function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Saves a value on this device; returns false when storage is full or blocked */
export function writeStorage(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** Removes a value from this device, ignoring unavailable storage */
export function removeStorage(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing was saved if storage is unavailable
  }
}
