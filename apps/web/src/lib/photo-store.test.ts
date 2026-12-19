import { describe, expect, it } from "vitest";

import { NoIndexedDb, fallingBack, memoryPhotoStore, type PhotoStore } from "./photo-store.ts";

const photo = new Blob(["bulb"], { type: "image/webp" });

/** IndexedDB that holds photos but refuses one put, as a full disk does */
function fullOnce(kept: PhotoStore): PhotoStore {
  let refused = false;
  return {
    ...kept,
    put: async (id, blob) => {
      if (!refused) {
        refused = true;
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      }
      await kept.put(id, blob);
    },
  };
}

/** IndexedDB that won't open, as in some private windows */
const unopenable: PhotoStore = {
  get: async () => Promise.reject(new NoIndexedDb(new Error("blocked"))),
  put: async () => Promise.reject(new NoIndexedDb(new Error("blocked"))),
  ids: async () => Promise.reject(new NoIndexedDb(new Error("blocked"))),
  remove: async () => Promise.reject(new NoIndexedDb(new Error("blocked"))),
  clear: async () => Promise.reject(new NoIndexedDb(new Error("blocked"))),
};

describe("photos kept on the device", () => {
  it("stay readable after one put fails, which fails on its own", async () => {
    const indexedDb = memoryPhotoStore();
    await indexedDb.put("waiting", photo);
    const store = fallingBack(fullOnce(indexedDb));

    await expect(store.put("new", photo)).rejects.toThrow(/quota/);

    expect(await store.get("waiting")).toBe(photo);
  });

  it("are kept in memory where IndexedDB won't open", async () => {
    const store = fallingBack(unopenable);
    await store.put("new", photo);

    expect(await store.get("new")).toBe(photo);
  });
});
