// Photos kept on this device, as blobs by their id, in IndexedDB: the photos of shopping items on
// every list the device has, so they show in a shop without signal, and photos taken offline,
// until they've uploaded. The offline copy (offline-cache.ts) is JSON in localStorage and can't hold
// a photo, so they live here, and the copy holds only their ids. A photo id never changes what it
// points to, so a kept photo never goes stale. Tied to the person like the offline copy:
// forgetOfflineCache empties it.
//
// Where IndexedDB isn't there (a private window, an older browser, tests in Node), photos are kept
// in memory for as long as the app is open.

const DATABASE = "taskhold-photos";
const STORE = "photos";

export type PhotoStore = {
  get: (id: string) => Promise<Blob | undefined>;
  put: (id: string, photo: Blob) => Promise<void>;
  /** Every id kept */
  ids: () => Promise<string[]>;
  remove: (ids: readonly string[]) => Promise<void>;
  clear: () => Promise<void>;
};

/** A store in memory, for when IndexedDB isn't there */
export function memoryPhotoStore(): PhotoStore {
  const photos = new Map<string, Blob>();
  return {
    get: async (id) => photos.get(id),
    put: async (id, photo) => void photos.set(id, photo),
    ids: async () => [...photos.keys()],
    remove: async (ids) => ids.forEach((id) => photos.delete(id)),
    clear: async () => photos.clear(),
  };
}

/** IndexedDB won't open here at all (a private window, storage switched off) */
export class NoIndexedDb extends Error {
  constructor(cause: unknown) {
    super("IndexedDB won't open", { cause });
    this.name = "NoIndexedDb";
  }
}

function indexedDbPhotoStore(factory: IDBFactory): PhotoStore {
  let opening: Promise<IDBDatabase> | null = null;
  const open = () =>
    (opening ??= (async () => {
      try {
        const req = factory.open(DATABASE, 1);
        req.addEventListener("upgradeneeded", () => req.result.createObjectStore(STORE));
        return await request(req);
      } catch (err) {
        throw new NoIndexedDb(err);
      }
    })());

  async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) {
    const database = await open();
    return request(work(database.transaction(STORE, mode).objectStore(STORE)));
  }

  return {
    get: async (id) => {
      const found: unknown = await run("readonly", (store) => store.get(id));
      return found instanceof Blob ? found : undefined;
    },
    put: async (id, photo) => {
      await run("readwrite", (store) => store.put(photo, id));
    },
    ids: async () => {
      const keys = await run("readonly", (store) => store.getAllKeys());
      return keys.filter((key) => typeof key === "string");
    },
    remove: async (ids) => {
      for (const id of ids) await run("readwrite", (store) => store.delete(id));
    },
    clear: async () => {
      await run("readwrite", (store) => store.clear());
    },
  };
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.addEventListener("success", () => resolve(req.result));
    req.addEventListener("error", () => reject(req.error ?? new Error("IndexedDB request failed")));
  });
}

/**
 * IndexedDB when it opens, memory otherwise: a store that won't open (Firefox's private windows used
 * to refuse) falls back for good, keeping what it's given since. Any other failure (a full disk on
 * one put) is that call's alone: the photos already kept, uploads waiting among them, stay readable.
 */
export function fallingBack(primary: PhotoStore): PhotoStore {
  const memory = memoryPhotoStore();
  let current = primary;
  const guarded =
    <Args extends unknown[], R>(pick: (store: PhotoStore) => (...args: Args) => Promise<R>) =>
    async (...args: Args): Promise<R> => {
      try {
        return await pick(current)(...args);
      } catch (err) {
        if (!(err instanceof NoIndexedDb)) throw err;
        current = memory;
        return pick(memory)(...args);
      }
    };
  return {
    get: guarded((store) => store.get),
    put: guarded((store) => store.put),
    ids: guarded((store) => store.ids),
    remove: guarded((store) => store.remove),
    clear: guarded((store) => store.clear),
  };
}

/** This device's photos */
export const photoStore: PhotoStore =
  typeof indexedDB === "undefined"
    ? memoryPhotoStore()
    : fallingBack(indexedDbPhotoStore(indexedDB));
