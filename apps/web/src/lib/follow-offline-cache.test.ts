import { QueryClient } from "@tanstack/react-query";
import { memoryPlatform } from "@taskhold/core/lib/memory-platform.ts";
import { STORAGE_KEY, openOfflineCache } from "@taskhold/core/lib/offline-cache.ts";
import { installPlatform, platform } from "@taskhold/core/lib/platform.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { followOfflineCache } from "./follow-offline-cache.ts";

type Listener = (event: object) => void;

const lists = [{ id: "groceries", name: "Groceries" }];
const reload = vi.fn();
const listeners = new Map<string, Listener>();
const page = {
  visibilityState: "visible",
  addEventListener: (type: string, listener: Listener) => void listeners.set(type, listener),
};
const fire = (type: string, event: object = {}) => {
  const listener = listeners.get(type);
  if (!listener) throw new Error(`Nothing listens for ${type}`);
  listener(event);
};
const saved = () => platform().storage.read(STORAGE_KEY);

let queryClient: QueryClient;

beforeEach(async () => {
  vi.useFakeTimers();
  reload.mockClear();
  listeners.clear();
  page.visibilityState = "visible";
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", page);
  vi.stubGlobal("location", { reload });
  installPlatform(memoryPlatform());
  queryClient = new QueryClient();
  await openOfflineCache(queryClient, null);
  await openOfflineCache(queryClient, "sam");
  followOfflineCache();
  queryClient.setQueryData(["shopping", "lists"], lists);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("leaving the app", () => {
  it.each(["visibilitychange", "pagehide"])("saves the offline copy at once on %s", (type) => {
    page.visibilityState = "hidden";
    expect(saved()).toBeNull();

    fire(type);

    expect(saved()).toContain("Groceries");
  });

  it("waits for the usual moment when the page only comes back into view", () => {
    fire("visibilitychange");

    expect(saved()).toBeNull();
  });
});

describe("another tab of the app", () => {
  it.each([
    ["signs out", { key: STORAGE_KEY, newValue: null }],
    ["clears all storage", { key: null, newValue: null }],
    ["signs in as someone else", { key: STORAGE_KEY, newValue: '{"buster":"2:bo"}' }],
  ])("when it %s, empties this tab and starts it again", (_, event) => {
    fire("storage", event);

    expect(queryClient.getQueryData(["shopping", "lists"])).toBeUndefined();
    expect(reload).toHaveBeenCalledOnce();
  });

  it.each([
    ["saves for the same person", { key: STORAGE_KEY, newValue: '{"buster":"2:sam"}' }],
    ["changes something else on the device", { key: "taskhold:ticks", newValue: "left" }],
  ])("leaves this tab alone when it %s", (_, event) => {
    fire("storage", event);

    expect(queryClient.getQueryData(["shopping", "lists"])).toEqual(lists);
    expect(reload).not.toHaveBeenCalled();
  });
});
