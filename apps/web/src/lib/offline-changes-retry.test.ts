// When a change whose request failed is sent again, and when it's rolled back. What happens when
// the API gives no answer at all is in offline-changes.test.ts.
import { QueryClient, queryOptions } from "@tanstack/react-query";
import { DetailedError } from "@taskhold/api/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { changeFailed } from "./feedback.ts";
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

/** The API's own error answer */
const answered = (statusCode: number, code: string) =>
  new DetailedError("Failed", {
    statusCode,
    detail: { data: { error: { code, message: "Failed" } } },
  });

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
  await vi.advanceTimersByTimeAsync(5000);
  await sent;

  expect(send).toHaveBeenCalledTimes(2);
  expect(shown(queryClient)).toEqual(["milk"]);
  expect(changeFailed).not.toHaveBeenCalled();
});

it("gives up on a change the server fails on every time, so the ones after it go", async () => {
  const queryClient = appClient();
  send.mockImplementation((note) =>
    note === "milk" ? Promise.reject(answered(500, "INTERNAL_ERROR")) : Promise.resolve({}),
  );

  const failing = runChange(queryClient, add, "milk").catch(() => "gave up");
  const next = runChange(queryClient, add, "bread");
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  expect(send).not.toHaveBeenCalledWith("bread");

  await vi.advanceTimersByTimeAsync(5 * 60_000);
  expect(await failing).toBe("gave up");
  await next;
  expect(send).toHaveBeenLastCalledWith("bread");
  expect(changeFailed).toHaveBeenCalledOnce();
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
