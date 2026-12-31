import {
  STORAGE_KEY,
  letGoOfReplacedCopy,
  saveOfflineCacheNow,
} from "@taskhold/core/lib/offline-cache.ts";

export function followOfflineCache(): void {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") saveOfflineCacheNow();
  });
  window.addEventListener("pagehide", saveOfflineCacheNow);
  window.addEventListener("storage", ({ key, newValue }) => {
    if (key !== null && key !== STORAGE_KEY) return;
    if (letGoOfReplacedCopy(newValue)) location.reload();
  });
}
