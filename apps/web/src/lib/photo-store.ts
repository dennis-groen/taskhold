const DATABASE = "taskhold-photos";
const STORE = "photos";

export type PhotoStore = {
  get: (id: string) => Promise<Blob | undefined>;
  put: (id: string, photo: Blob) => Promise<void>;
  ids: () => Promise<string[]>;
  remove: (ids: readonly string[]) => Promise<void>;
  clear: () => Promise<void>;
};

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

// https://bugzilla.mozilla.org/show_bug.cgi?id=1639542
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

export const photoStore: PhotoStore =
  typeof indexedDB === "undefined"
    ? memoryPhotoStore()
    : fallingBack(indexedDbPhotoStore(indexedDB));
