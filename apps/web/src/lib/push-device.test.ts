import { memoryPlatform } from "@taskhold/core/lib/memory-platform.ts";
import { installPlatform } from "@taskhold/core/lib/platform.ts";
import { afterEach, expect, it, vi } from "vitest";

import { forgetPushDevice } from "./push-device.ts";

afterEach(() => vi.unstubAllGlobals());

function notificationsOn(fetch: (path: string, init?: RequestInit) => Promise<Response>) {
  const unsubscribe = vi.fn(() => Promise.resolve(true));
  const subscription = { endpoint: "https://push.example/this-device", unsubscribe };
  const pushManager = { getSubscription: () => Promise.resolve(subscription) };
  vi.stubGlobal("navigator", {
    serviceWorker: { getRegistration: () => Promise.resolve({ pushManager }) },
  });
  vi.stubGlobal("window", { PushManager: vi.fn(), Notification: vi.fn() });
  installPlatform(memoryPlatform({ fetch }));
  return unsubscribe;
}

it("stops notifications on this device and tells the API which device it was", async () => {
  const fetch = vi.fn(
    async (_path: string, _init?: RequestInit) => new Response(null, { status: 204 }),
  );
  const unsubscribe = notificationsOn(fetch);

  await forgetPushDevice();

  expect(unsubscribe).toHaveBeenCalledOnce();
  expect(fetch).toHaveBeenCalledExactlyOnceWith(
    "/api/reminders/subscription",
    expect.objectContaining({
      method: "DELETE",
      body: JSON.stringify({ endpoint: "https://push.example/this-device" }),
    }),
  );
});

it("still stops them when the API can't be reached", async () => {
  const unsubscribe = notificationsOn(() => Promise.reject(new TypeError("Failed to fetch")));

  await expect(forgetPushDevice()).resolves.toBeUndefined();

  expect(unsubscribe).toHaveBeenCalledOnce();
});
