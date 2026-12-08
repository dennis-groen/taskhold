import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ViewerUnavailableError, type Viewer } from "./auth.api.ts";

const fetchViewer = vi.hoisted(() => vi.fn<() => Promise<Viewer>>());
vi.mock("./auth.api.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./auth.api.ts")>()),
  fetchViewer,
}));

const demo = { available: false, endsAt: null };
const sam = { id: "sam", name: "Sam", email: "sam@example.com", image: null };
const atHome: Viewer = { user: sam, household: { id: "home", name: "Home", role: "owner" }, demo };
const leftHome: Viewer = { user: sam, household: null, demo };

/** localStorage as a browser has it, for Node */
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

/** The app as freshly opened: nothing asked yet, whatever an earlier visit saved on the device */
async function openApp() {
  vi.resetModules();
  const check = await import("./viewer-check.ts");
  const offlineCache = await import("@/lib/offline-cache.ts");
  return { ...check, ...offlineCache, queryClient: new QueryClient() };
}

/** A visit that asked the API and saved Sam's copy on the device, then closed the app */
async function visitedEarlier(viewer: Viewer) {
  fetchViewer.mockResolvedValueOnce(viewer);
  const app = await openApp();
  await app.whoIsSignedIn(app.queryClient, { wait: true });
  // Saving waits a moment after the last change; hiding the app saves at once
  await vi.advanceTimersByTimeAsync(1_000);
}

/** An answer from the API that arrives only when the test says so */
function slowAnswer() {
  const answer = { resolve: (_viewer: Viewer): void => undefined };
  fetchViewer.mockReturnValueOnce(
    new Promise<Viewer>((done) => {
      answer.resolve = done;
    }),
  );
  return answer;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("localStorage", memoryStorage());
  fetchViewer.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("opening the app", () => {
  it("opens a household page from the copy on the device, without waiting for the API", async () => {
    await visitedEarlier(atHome);
    const app = await openApp();
    slowAnswer();

    const signedIn = await app.whoIsSignedIn(app.queryClient, { wait: false });

    expect(signedIn).toEqual({ viewer: atHome, offline: false, unconfirmed: true });
  });

  it("loads the pages again once the API answers, so they get the whole household", async () => {
    await visitedEarlier(atHome);
    const app = await openApp();
    const answer = slowAnswer();
    const reload = vi.fn();
    app.onSignedInChange(reload);

    await app.whoIsSignedIn(app.queryClient, { wait: false });
    answer.resolve(atHome);
    await vi.advanceTimersByTimeAsync(0);

    expect(reload).toHaveBeenCalledOnce();
    expect(await app.whoIsSignedIn(app.queryClient, { wait: false })).toEqual({
      viewer: atHome,
      offline: false,
      unconfirmed: false,
    });
  });

  it("passes on an answer that came before the app started listening", async () => {
    await visitedEarlier(atHome);
    const app = await openApp();
    fetchViewer.mockResolvedValueOnce(leftHome);

    await app.whoIsSignedIn(app.queryClient, { wait: false });
    await vi.advanceTimersByTimeAsync(0);
    const reload = vi.fn();
    app.onSignedInChange(reload);

    expect(reload).toHaveBeenCalledOnce();
  });

  it("carries on as offline when the API's answer can't be used, instead of waiting for it", async () => {
    await visitedEarlier(atHome);
    const app = await openApp();
    fetchViewer.mockRejectedValueOnce(new Error("Not the answer the app expects"));
    const reload = vi.fn();
    app.onSignedInChange(reload);

    await app.whoIsSignedIn(app.queryClient, { wait: false });
    await vi.advanceTimersByTimeAsync(0);

    expect(reload).toHaveBeenCalledOnce();
    // Asked again in the background, as offline pages are
    slowAnswer();
    expect(await app.whoIsSignedIn(app.queryClient, { wait: false })).toEqual({
      viewer: atHome,
      offline: true,
      unconfirmed: false,
    });
  });

  it("waits for the API on sign-in, onboarding and invite pages", async () => {
    await visitedEarlier(atHome);
    const app = await openApp();
    const answer = slowAnswer();

    const signedIn = vi.fn();
    void app.whoIsSignedIn(app.queryClient, { wait: true }).then(signedIn);
    await vi.advanceTimersByTimeAsync(0);
    expect(signedIn).not.toHaveBeenCalled();

    answer.resolve(leftHome);
    await vi.advanceTimersByTimeAsync(0);
    expect(signedIn).toHaveBeenCalledWith({ viewer: leftHome, offline: false, unconfirmed: false });
  });

  it("waits for the API when nothing is saved on the device", async () => {
    const app = await openApp();
    fetchViewer.mockResolvedValueOnce(atHome);

    const signedIn = await app.whoIsSignedIn(app.queryClient, { wait: false });

    expect(signedIn.unconfirmed).toBe(false);
  });
});

/** The app open on a household page, with the API's answer in hand */
async function signedInAtHome() {
  const app = await openApp();
  fetchViewer.mockResolvedValueOnce(atHome);
  await app.whoIsSignedIn(app.queryClient, { wait: true });
  const reload = vi.fn();
  app.onSignedInChange(reload);
  return { ...app, reload };
}

describe("changing pages", () => {
  it("doesn't ask the API again for a page opened just after it answered", async () => {
    const app = await signedInAtHome();

    await app.whoIsSignedIn(app.queryClient, { wait: false });

    expect(fetchViewer).toHaveBeenCalledOnce();
  });

  it("shows the next page straight away and follows a removal from the household", async () => {
    const app = await signedInAtHome();
    await vi.advanceTimersByTimeAsync(10_000);
    const answer = slowAnswer();

    // The page opens with what was known before the API answers
    expect((await app.whoIsSignedIn(app.queryClient, { wait: false })).viewer).toEqual(atHome);
    answer.resolve(leftHome);
    await vi.advanceTimersByTimeAsync(0);

    expect(app.reload).toHaveBeenCalledOnce();
    // Without a household, the reloaded page waits for the API before sending them to onboarding
    fetchViewer.mockResolvedValueOnce(leftHome);
    expect((await app.whoIsSignedIn(app.queryClient, { wait: false })).viewer).toEqual(leftHome);
  });

  it("leaves the pages alone when the API says the same", async () => {
    const app = await signedInAtHome();
    await vi.advanceTimersByTimeAsync(10_000);
    fetchViewer.mockResolvedValueOnce(atHome);

    await app.whoIsSignedIn(app.queryClient, { wait: false });
    await vi.advanceTimersByTimeAsync(0);

    expect(fetchViewer).toHaveBeenCalledTimes(2);
    expect(app.reload).not.toHaveBeenCalled();
  });

  it("opens from the device once the API can't be reached any more", async () => {
    const app = await signedInAtHome();
    await vi.advanceTimersByTimeAsync(10_000);
    fetchViewer.mockRejectedValueOnce(new ViewerUnavailableError());

    await app.whoIsSignedIn(app.queryClient, { wait: false });
    await vi.advanceTimersByTimeAsync(0);

    expect(app.reload).toHaveBeenCalledOnce();
    expect(await app.whoIsSignedIn(app.queryClient, { wait: false })).toMatchObject({
      viewer: atHome,
      offline: true,
    });
  });

  it("asks afresh after leaving, not trusting a question that left before", async () => {
    const app = await signedInAtHome();
    await vi.advanceTimersByTimeAsync(10_000);
    // A check in the background, still on its way over slow Wi-Fi when the person leaves
    const before = slowAnswer();
    await app.whoIsSignedIn(app.queryClient, { wait: false });

    // Leaving sends them to onboarding, which waits for the API
    fetchViewer.mockResolvedValueOnce(leftHome);
    const signedIn = await app.whoIsSignedIn(app.queryClient, { wait: true });
    expect(signedIn.viewer).toEqual(leftHome);

    // The older answer arriving late doesn't put them back in the household
    before.resolve(atHome);
    await vi.advanceTimersByTimeAsync(0);
    expect(app.keptForOffline(app.queryClient, "viewer")).toEqual(leftHome);
  });
});
