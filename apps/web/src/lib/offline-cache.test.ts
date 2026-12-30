import { QueryClient, dehydrate } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readStorage, removeStorage, writeStorage } from "./device-storage.ts";

vi.hoisted(() => {
  Object.assign(globalThis, { window: globalThis });
});

const STORAGE_KEY = "taskhold:offline-cache";

function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, value),
  };
}

async function openApp() {
  vi.resetModules();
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
  await queryClient.prefetchQuery({
    queryKey: ["shopping", "lists"],
    queryFn: () => Promise.reject(error),
    retry: false,
  });
  await vi.advanceTimersByTimeAsync(1_000);
}

type WindowListener = (event: Event | Pick<StorageEvent, "key" | "newValue">) => void;
const windowListeners = new Map<string, WindowListener>();
const reload = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("localStorage", memoryStorage());
  windowListeners.clear();
  vi.stubGlobal("addEventListener", (type: string, listener: WindowListener) => {
    windowListeners.set(type, listener);
  });
  reload.mockClear();
  vi.stubGlobal("location", { reload });
});

function otherTabStores(newValue: string | null) {
  if (newValue === null) removeStorage(STORAGE_KEY);
  else writeStorage(STORAGE_KEY, newValue);
  const listener = windowListeners.get("storage");
  if (!listener) throw new Error("The app doesn't follow other tabs");
  listener({ key: STORAGE_KEY, newValue });
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function notificationsOn() {
  const unsubscribe = vi.fn(() => Promise.resolve(true));
  const subscription = { endpoint: "https://push.example/this-device", unsubscribe };
  const pushManager = { getSubscription: () => Promise.resolve(subscription) };
  vi.stubGlobal("navigator", {
    serviceWorker: { getRegistration: () => Promise.resolve({ pushManager }) },
  });
  vi.stubGlobal("PushManager", vi.fn());
  vi.stubGlobal("Notification", vi.fn());
  vi.stubGlobal("fetch", () => Promise.resolve(new Response(null, { status: 204 })));
  return unsubscribe;
}

describe("notifications on a device whose session ended", () => {
  it.each([
    ["nobody is signed in", null],
    ["someone else is signed in", "bo"],
  ])("stop once the server says %s", async (_, userId) => {
    await useOnlineAsSam();
    const unsubscribe = notificationsOn();

    const app = await openApp();
    await app.openOfflineCache(app.queryClient, userId);
    await vi.advanceTimersByTimeAsync(0);

    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it("stay on for the same person, also while the server can't be reached", async () => {
    await useOnlineAsSam();
    const unsubscribe = notificationsOn();

    const app = await openApp();
    await app.openSavedCopy(app.queryClient);
    await app.openOfflineCache(app.queryClient, "sam");
    await vi.advanceTimersByTimeAsync(0);

    expect(unsubscribe).not.toHaveBeenCalled();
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
    expect(readStorage(STORAGE_KEY)).not.toBeNull();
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
    expect(readStorage(STORAGE_KEY)).toBeNull();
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
    expect(readStorage(STORAGE_KEY)).toBeNull();
  });

  it("ignores a copy saved by an older version of the app", async () => {
    await useOnlineAsSam();
    const saved = readStorage(STORAGE_KEY) ?? "";
    expect(saved).toContain('"buster":"2:sam"');
    writeStorage(STORAGE_KEY, saved.replace('"buster":"2:sam"', '"buster":"1:sam"'));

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

describe("another tab of the app", () => {
  it.each([
    ["signs out", null],
    ["signs in as someone else", JSON.stringify({ buster: "2:bo", timestamp: 0 })],
  ])("when it %s, stops this tab saving the last person's data", async (_, newValue) => {
    const app = await useOnlineAsSam();
    app.queryClient.setQueryData(["shopping", "lists"], [...lists, { id: "diy", name: "DIY" }]);

    otherTabStores(newValue);
    app.queryClient.setQueryData(["todos"], ["Private thing"]);
    await vi.advanceTimersByTimeAsync(1_000);
    windowListeners.get("pagehide")?.(new Event("pagehide"));

    expect(readStorage(STORAGE_KEY)).toBe(newValue);
    expect(app.queryClient.getQueryData(["shopping", "lists"])).toBeUndefined();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("leaves this tab alone when it saves for the same person", async () => {
    const app = await useOnlineAsSam();
    const other = JSON.stringify({
      buster: "2:sam",
      timestamp: Temporal.Now.instant().epochMilliseconds,
      clientState: {},
    });

    otherTabStores(other);

    expect(app.queryClient.getQueryData(["shopping", "lists"])).toEqual(lists);
    expect(reload).not.toHaveBeenCalled();
  });
});

async function storeOf() {
  return (await import("./photo-store.ts")).photoStore;
}

describe("photos kept with the copy", () => {
  const photo = new Blob(["bulb"], { type: "image/webp" });

  it("stay for the person they were kept for", async () => {
    await useOnlineAsSam();
    const app = await openApp();
    const store = await storeOf();
    await store.put("bulbs", photo);

    await app.openOfflineCache(app.queryClient, "sam");

    expect(await store.ids()).toEqual(["bulbs"]);
  });

  it("go when nobody is signed in any more, or someone else is", async () => {
    await useOnlineAsSam();
    const expired = await openApp();
    const kept = await storeOf();
    await kept.put("bulbs", photo);
    await expired.openOfflineCache(expired.queryClient, null);
    expect(await kept.ids()).toEqual([]);

    await useOnlineAsSam();
    const other = await openApp();
    const store = await storeOf();
    await store.put("bulbs", photo);
    await other.openOfflineCache(other.queryClient, "noor");
    expect(await store.ids()).toEqual([]);
  });
});
