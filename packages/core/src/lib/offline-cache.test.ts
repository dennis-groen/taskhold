import { noop, QueryClient, dehydrate } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { memoryStorage, type DeviceStorage } from "./device-storage.ts";
import { memoryPlatform } from "./memory-platform.ts";
import { memoryPhotoStore, type PhotoStore } from "./photo-store.ts";

const STORAGE_KEY = "taskhold:offline-cache";

let storage: DeviceStorage;
let photos: PhotoStore;
const forgetPushDevice = vi.fn(() => Promise.resolve());

async function openApp() {
  vi.resetModules();
  const { installPlatform } = await import("./platform.ts");
  installPlatform(memoryPlatform({ storage, photos, forgetPushDevice }));
  const offlineCache = await import("./offline-cache.ts");
  return { ...offlineCache, queryClient: new QueryClient() };
}

const viewer = { user: { id: "sam", name: "Sam" }, household: { id: "home", name: "Home" } };
const lists = [{ id: "groceries", name: "Groceries" }];

async function useOnlineAsSam() {
  const app = await openApp();
  await app.openOfflineCache(app.queryClient, "sam");
  app.keepForOffline(app.queryClient, "viewer", viewer);
  app.queryClient.setQueryData(["shopping", "lists"], lists);
  await vi.advanceTimersByTimeAsync(1_000);
  return app;
}

async function failRefresh(queryClient: QueryClient, error: Error) {
  await queryClient
    .query({
      queryKey: ["shopping", "lists"],
      queryFn: () => Promise.reject(error),
      retry: false,
    })
    .catch(noop);
  await vi.advanceTimersByTimeAsync(1_000);
}

beforeEach(() => {
  vi.useFakeTimers();
  storage = memoryStorage();
  photos = memoryPhotoStore();
  forgetPushDevice.mockClear();
});

afterEach(() => vi.useRealTimers());

describe("notifications on a device whose session ended", () => {
  it.each([
    ["nobody is signed in", null],
    ["someone else is signed in", "bo"],
  ])("stop once the server says %s", async (_, userId) => {
    await useOnlineAsSam();

    const app = await openApp();
    await app.openOfflineCache(app.queryClient, userId);
    await vi.advanceTimersByTimeAsync(0);

    expect(forgetPushDevice).toHaveBeenCalledOnce();
  });

  it("stay on for the same person, also while the server can't be reached", async () => {
    await useOnlineAsSam();

    const app = await openApp();
    await app.openSavedCopy(app.queryClient);
    await app.openOfflineCache(app.queryClient, "sam");
    await vi.advanceTimersByTimeAsync(0);

    expect(forgetPushDevice).not.toHaveBeenCalled();
  });
});

describe("opening the app without a connection", () => {
  it("brings back the lists and who they belong to, without asking the server", async () => {
    await useOnlineAsSam();

    const app = await openApp();
    await app.openSavedCopy(app.queryClient);

    expect(app.keptForOffline(app.queryClient, "viewer")).toEqual(viewer);
    expect(app.queryClient.getQueryData(["shopping", "lists"])).toEqual(lists);
  });

  it("keeps what was restored when the check comes back as the same person", async () => {
    await useOnlineAsSam();
    const app = await openApp();
    await app.openSavedCopy(app.queryClient);

    await app.openOfflineCache(app.queryClient, "sam");

    expect(app.queryClient.getQueryData(["shopping", "lists"])).toEqual(lists);
    expect(storage.read(STORAGE_KEY)).not.toBeNull();
  });

  it("holds waiting changes back while the server can't be reached, and sends them once it can", async () => {
    await useOnlineAsSam();

    const app = await openApp();
    const resume = vi.spyOn(app.queryClient, "resumePausedMutations");
    await app.openSavedCopy(app.queryClient);
    expect(resume).not.toHaveBeenCalled();

    await app.openOfflineCache(app.queryClient, "sam");
    await vi.advanceTimersByTimeAsync(0);
    expect(resume).toHaveBeenCalledOnce();
  });

  it.each([
    ["someone else", "bo"],
    ["nobody", null],
  ])("drops the copy when the check comes back as %s", async (_, userId) => {
    await useOnlineAsSam();
    const app = await openApp();
    await app.openSavedCopy(app.queryClient);

    await app.openOfflineCache(app.queryClient, userId);

    expect(app.keptForOffline(app.queryClient, "viewer")).toBeUndefined();
    expect(app.queryClient.getQueryData(["shopping", "lists"])).toBeUndefined();
    expect(storage.read(STORAGE_KEY)).toBeNull();
  });

  it("restores nothing after signing out", async () => {
    const online = await useOnlineAsSam();
    online.forgetOfflineCache(online.queryClient);

    const app = await openApp();
    await app.openSavedCopy(app.queryClient);

    expect(app.keptForOffline(app.queryClient, "viewer")).toBeUndefined();
    expect(app.queryClient.getQueryCache().getAll()).toEqual([]);
  });

  it("restores nothing from a copy saved more than a week ago", async () => {
    await useOnlineAsSam();
    vi.setSystemTime(Temporal.Now.instant().add({ hours: 8 * 24 }).epochMilliseconds);

    const app = await openApp();
    await app.openSavedCopy(app.queryClient);

    expect(app.keptForOffline(app.queryClient, "viewer")).toBeUndefined();
    expect(storage.read(STORAGE_KEY)).toBeNull();
  });

  it("ignores a copy saved by an older version of the app", async () => {
    await useOnlineAsSam();
    const saved = storage.read(STORAGE_KEY) ?? "";
    expect(saved).toContain('"buster":"2:sam"');
    storage.write(STORAGE_KEY, saved.replace('"buster":"2:sam"', '"buster":"1:sam"'));

    const app = await openApp();
    await app.openSavedCopy(app.queryClient);

    expect(app.queryClient.getQueryCache().getAll()).toEqual([]);
  });

  it("keeps what it was given while the app stays open, without a page using it", async () => {
    const app = await useOnlineAsSam();

    await vi.advanceTimersByTimeAsync(2 * 24 * 60 * 60 * 1_000);

    expect(app.keptForOffline(app.queryClient, "viewer")).toEqual(viewer);
  });
});

describe("what's kept on the device", () => {
  it("keeps only lists, chores and to-dos", async () => {
    const { queryClient, dehydrateOptions } = await openApp();
    queryClient.setQueryData(["shopping", "list", "groceries"], { id: "groceries", items: [] });
    queryClient.setQueryData(["reminders", "status"], { enabled: true });

    const { queries } = dehydrate(queryClient, dehydrateOptions);
    expect(queries.map((query) => query.queryKey)).toEqual([["shopping", "list", "groceries"]]);
  });

  it("keeps a page whose refresh got no answer, and opens it as if it had loaded", async () => {
    const { queryClient } = await useOnlineAsSam();
    await failRefresh(queryClient, new TypeError("Failed to fetch"));
    expect(queryClient.getQueryState(["shopping", "lists"])?.status).toBe("error");

    const app = await openApp();
    await app.openSavedCopy(app.queryClient);

    expect(app.queryClient.getQueryState(["shopping", "lists"])).toMatchObject({
      data: lists,
      status: "success",
      error: null,
    });
  });

  it("drops a page the API turned down", async () => {
    const { queryClient } = await useOnlineAsSam();
    await failRefresh(queryClient, new Error("LIST_NOT_FOUND"));

    const app = await openApp();
    await app.openSavedCopy(app.queryClient);

    expect(app.queryClient.getQueryData(["shopping", "lists"])).toBeUndefined();
  });
});

describe("another running copy of the app", () => {
  it.each([
    ["signs out", null],
    ["signs in as someone else", JSON.stringify({ buster: "2:bo", timestamp: 0 })],
  ])("when it %s, stops this one saving the last person's data", async (_, saved) => {
    const app = await useOnlineAsSam();
    app.queryClient.setQueryData(["shopping", "lists"], [...lists, { id: "diy", name: "DIY" }]);
    storage.remove(STORAGE_KEY);

    expect(app.letGoOfReplacedCopy(saved)).toBe(true);
    app.queryClient.setQueryData(["todos"], ["Private thing"]);
    await vi.advanceTimersByTimeAsync(1_000);
    app.saveOfflineCacheNow();

    expect(storage.read(STORAGE_KEY)).toBeNull();
    expect(app.queryClient.getQueryData(["shopping", "lists"])).toBeUndefined();
  });

  it("leaves this one alone when it saves for the same person", async () => {
    const app = await useOnlineAsSam();

    expect(app.letGoOfReplacedCopy(JSON.stringify({ buster: "2:sam" }))).toBe(false);

    expect(app.queryClient.getQueryData(["shopping", "lists"])).toEqual(lists);
  });
});

describe("when the app is about to close", () => {
  it("saves what's waiting to be saved without the usual delay", async () => {
    const app = await useOnlineAsSam();
    app.queryClient.setQueryData(["todos"], ["Post the letter"]);
    expect(storage.read(STORAGE_KEY)).not.toContain("Post the letter");

    app.saveOfflineCacheNow();

    expect(storage.read(STORAGE_KEY)).toContain("Post the letter");
  });
});

describe("photos kept with the copy", () => {
  const photo = new Blob(["bulb"], { type: "image/webp" });

  it("stay for the person they were kept for", async () => {
    await useOnlineAsSam();
    const app = await openApp();
    await photos.put("bulbs", photo);

    await app.openOfflineCache(app.queryClient, "sam");

    expect(await photos.ids()).toEqual(["bulbs"]);
  });

  it("go when nobody is signed in any more, or someone else is", async () => {
    await useOnlineAsSam();
    const expired = await openApp();
    await photos.put("bulbs", photo);
    await expired.openOfflineCache(expired.queryClient, null);
    expect(await photos.ids()).toEqual([]);

    await useOnlineAsSam();
    const other = await openApp();
    await photos.put("bulbs", photo);
    await other.openOfflineCache(other.queryClient, "noor");
    expect(await photos.ids()).toEqual([]);
  });
});
