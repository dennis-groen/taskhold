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
