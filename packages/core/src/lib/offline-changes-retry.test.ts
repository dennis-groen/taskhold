import { QueryClient, dehydrate, hydrate, queryOptions } from "@tanstack/react-query";
import type { PersistedClient } from "@tanstack/query-persist-client-core";
import { DetailedError } from "@taskhold/api/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { changeFailed } from "./feedback.ts";
import { asWaiting, dehydrateOptions, forgetOfflineCache } from "./offline-cache.ts";
import { defineChange, registerChanges, runChange } from "./offline-changes.ts";

vi.mock("./feedback.ts", () => ({ changeFailed: vi.fn(), offerUndo: vi.fn() }));

const send = vi.fn<(note: string) => Promise<unknown>>();
const notesQuery = () =>
  queryOptions({
    queryKey: ["todos", "notes"],
    queryFn: (): Promise<string[]> => Promise.resolve([]),
  });
const add = defineChange("todos", "add", {
  idempotent: true,
  ordered: true,
  send: (note: string) => send(note),
  target: () => notesQuery().queryKey,
  apply: (notes, note) => [...notes, note],
});

function appClient() {
  const queryClient = new QueryClient();
  registerChanges(queryClient, { add });
  queryClient.setQueryData(notesQuery().queryKey, []);
  return queryClient;
}

const shown = (queryClient: QueryClient) => queryClient.getQueryData(notesQuery().queryKey);

const answered = (statusCode: number, code: string) =>
  new DetailedError("Failed", {
    statusCode,
    detail: { data: { error: { code, message: "Failed" } } },
  });

const failOnMilk = (note: string) =>
  note === "milk" ? Promise.reject(answered(500, "INTERNAL_ERROR")) : Promise.resolve({});

const MINUTE = 60_000;

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it.each([
  ["the server fails", answered(500, "INTERNAL_ERROR")],
  ["the database is down", answered(503, "UNAVAILABLE")],
  ["a proxy says it's too busy", new DetailedError("Busy", { statusCode: 429 })],
])("sends a change again when %s, instead of losing it", async (_when, failure) => {
  const queryClient = appClient();
  send.mockRejectedValueOnce(failure).mockResolvedValue({});

  const sent = runChange(queryClient, add, "milk");
  await vi.advanceTimersByTimeAsync(5_000);
  await sent;

  expect(send).toHaveBeenCalledTimes(2);
  expect(shown(queryClient)).toEqual(["milk"]);
  expect(changeFailed).not.toHaveBeenCalled();
});

it("never waits longer than ten seconds to try again, so Try now isn't left hanging", async () => {
  const queryClient = appClient();
  send.mockRejectedValue(new TypeError("Failed to fetch"));

  void runChange(queryClient, add, "milk").catch(() => {});
  await vi.advanceTimersByTimeAsync(5 * MINUTE);
  send.mockClear();
  await vi.advanceTimersByTimeAsync(30_000);

  expect(send).toHaveBeenCalledTimes(3);
});

it("keeps a change the server fails on just as it comes back from a long outage", async () => {
  const queryClient = appClient();
  send.mockRejectedValue(answered(503, "UNAVAILABLE"));
  const sent = runChange(queryClient, add, "milk");
  await vi.advanceTimersByTimeAsync(30 * MINUTE);

  send.mockRejectedValueOnce(answered(500, "INTERNAL_ERROR")).mockResolvedValue({});
  await vi.advanceTimersByTimeAsync(MINUTE);
  await sent;

  expect(shown(queryClient)).toEqual(["milk"]);
  expect(changeFailed).not.toHaveBeenCalled();
});

it("gives up on a change the server fails on every time, so the ones after it go", async () => {
  const queryClient = appClient();
  send.mockImplementation(failOnMilk);

  const failing = runChange(queryClient, add, "milk").catch(() => "gave up");
  const next = runChange(queryClient, add, "bread");
  await vi.advanceTimersByTimeAsync(5 * MINUTE);
  expect(send).not.toHaveBeenCalledWith("bread");

  await vi.advanceTimersByTimeAsync(5 * MINUTE);
  expect(await failing).toBe("gave up");
  await next;
  expect(send).toHaveBeenLastCalledWith("bread");
  expect(changeFailed).toHaveBeenCalledOnce();
});

it("gives up on it over several short visits to the app too, not only a long one", async () => {
  const parse: (saved: string) => PersistedClient = JSON.parse;
  send.mockImplementation(failOnMilk);
  let queryClient = appClient();
  void runChange(queryClient, add, "milk").catch(() => {});
  void runChange(queryClient, add, "bread").catch(() => {});

  for (let visit = 0; visit < 6; visit++) {
    await vi.advanceTimersByTimeAsync(2 * MINUTE);
    send.mockImplementation(() => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(10_000);
    const clientState = dehydrate(queryClient, dehydrateOptions);
    const saved = JSON.stringify(asWaiting({ buster: "", timestamp: 0, clientState }));

    send.mockImplementation(failOnMilk);
    queryClient = appClient();
    hydrate(queryClient, parse(saved).clientState);
    void queryClient.resumePausedMutations();
  }

  expect(send).toHaveBeenLastCalledWith("bread");
  expect(changeFailed).toHaveBeenCalledOnce();
});

it.each([
  ["while it waits to try again", 200],
  ["while its request is on its way", 1_500],
])("lets go of a change when the person signs out %s", async (_when, signOutAfter) => {
  const queryClient = appClient();
  let turnDown: () => void = vi.fn();
  send.mockRejectedValueOnce(answered(500, "INTERNAL_ERROR")).mockImplementation(
    () =>
      new Promise((_resolve, reject) => {
        turnDown = () => reject(answered(401, "UNAUTHENTICATED"));
      }),
  );
  void runChange(queryClient, add, "milk").catch(() => {});
  await vi.advanceTimersByTimeAsync(signOutAfter);

  const sentBefore = send.mock.calls.length;
  forgetOfflineCache(queryClient);
  turnDown();
  await vi.advanceTimersByTimeAsync(MINUTE);

  expect(send).toHaveBeenCalledTimes(sentBefore);
  expect(shown(queryClient)).toBeUndefined();
  expect(changeFailed).not.toHaveBeenCalled();
});

it("sends the next person's changes as usual after someone signed out", async () => {
  const queryClient = appClient();
  send.mockRejectedValue(answered(500, "INTERNAL_ERROR"));
  void runChange(queryClient, add, "milk").catch(() => {});
  await vi.advanceTimersByTimeAsync(200);
  forgetOfflineCache(queryClient);

  send.mockClear();
  send.mockResolvedValue({});
  await runChange(queryClient, add, "bread");
  await vi.advanceTimersByTimeAsync(MINUTE);

  expect(send).toHaveBeenCalledExactlyOnceWith("bread");
});

it.each([
  ["turns it down", answered(400, "INVALID_REQUEST")],
  ["says the demo's budget is spent", answered(429, "DEMO_BUDGET_SPENT")],
])("rolls a change back at once when the API %s", async (_when, failure) => {
  const queryClient = appClient();
  send.mockRejectedValue(failure);

  await expect(runChange(queryClient, add, "milk")).rejects.toThrow("Failed");
  expect(send).toHaveBeenCalledOnce();
  expect(shown(queryClient)).toEqual([]);
});
