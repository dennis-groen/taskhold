import { jest } from "@jest/globals";

import type { PhoneDevice } from "@/lib/phone-platform.ts";

import type { FakeApi } from "./fake-api.ts";

export type Phone = {
  keyValueStore: PhoneDevice["keyValueStore"];
  secrets: PhoneDevice["secrets"];
};

export type GoogleAnswer = { type: string; data?: { idToken: string } };

export function newPhone(): Phone {
  const items = new Map<string, string>();
  let secret: string | null = null;
  return {
    keyValueStore: {
      getItemSync: (key) => items.get(key) ?? null,
      setItemSync: (key, value) => void items.set(key, value),
      removeItemSync: (key) => items.delete(key),
    },
    secrets: {
      read: () => secret,
      write: (value) => {
        secret = value;
      },
      remove: () => {
        secret = null;
      },
    },
  };
}

let ids = 0;

export async function openApp({
  api,
  phone = newPhone(),
  at = "/",
  online = true,
  google = () => Promise.resolve({ type: "cancelled" }),
}: {
  api: FakeApi;
  phone?: Phone;
  at?: string;
  online?: boolean;
  google?: () => Promise<GoogleAnswer>;
}) {
  jest.resetModules();
  jest.doMock("react-native-nitro-google-signin", () => ({
    GoogleOneTapSignIn: {
      configure: () => {},
      presentExplicitSignIn: google,
      signOut: () => Promise.resolve(),
    },
    isSuccessResponse: ({ type }: GoogleAnswer) => type === "success",
  }));
  const { installPlatform } = jest.requireActual<typeof import("@taskhold/core/lib/platform.ts")>(
    "@taskhold/core/lib/platform.ts",
  );
  const { createPhonePlatform } =
    jest.requireActual<typeof import("@/lib/phone-platform.ts")>("@/lib/phone-platform.ts");
  const { sessionRefused } = jest.requireActual<typeof import("@/lib/refused-session.ts")>(
    "@/lib/refused-session.ts",
  );
  const { toasts } = jest.requireActual<typeof import("@/lib/toasts.ts")>("@/lib/toasts.ts");
  const { focusManager, onlineManager } =
    jest.requireActual<typeof import("@tanstack/react-query")>("@tanstack/react-query");
  const { saveOfflineCacheNow } = jest.requireActual<
    typeof import("@taskhold/core/lib/offline-cache.ts")
  >("@taskhold/core/lib/offline-cache.ts");
  const { Alert } = jest.requireActual<typeof import("react-native")>("react-native");
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  const { router } = jest.requireActual<typeof import("expo-router")>("expo-router");
  if (!online) api.setReachable(false);
  onlineManager.setOnline(online);
  installPlatform(
    createPhonePlatform({
      ...phone,
      apiUrl: "https://taskhold.test",
      fetch: api.fetch,
      newId: () => `33333333-3333-4333-8333-${String((ids += 1)).padStart(12, "0")}`,
      onFrontChange: () => () => {},
      onRefused: sessionRefused,
      showToast: toasts.show,
    }),
  );
  const { renderRouter } = jest.requireActual<typeof import("expo-router/testing-library")>(
    "expo-router/testing-library",
  );
  const testing = jest.requireActual<typeof import("@testing-library/react-native")>(
    "@testing-library/react-native",
  );
  const { act, userEvent } = testing;
  const rendered = await renderRouter("./src/app", { initialUrl: at });
  const user = userEvent.setup({
    advanceTimers: (ms) => jest.advanceTimersByTime(ms),
  });

  const wait = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));
  const setOnline = (connected: boolean) =>
    act(async () => {
      api.setReachable(connected);
      onlineManager.setOnline(connected);
      await jest.advanceTimersByTimeAsync(0);
    });

  return {
    get screen() {
      return testing.screen;
    },
    wait,
    act: (run: () => void) => act(async () => run()),
    alert,
    open: async (path: `/lists/${string}`) => {
      await act(async () => router.push(path));
      await wait(0);
    },
    setOnline,
    leaveAndComeBack: () =>
      act(async () => {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
        await jest.advanceTimersByTimeAsync(0);
      }),
    pathname: () => rendered.getPathname(),
    tap: async (name: string | RegExp, role: "button" | "checkbox" | "link" = "button") => {
      await user.press(testing.screen.getByRole(role, { name }));
      await wait(0);
    },
    close: async () => {
      saveOfflineCacheNow();
      await rendered.unmount();
      jest.clearAllTimers();
    },
  };
}
