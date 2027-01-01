import { noop, QueryClient, QueryObserver, queryOptions } from "@tanstack/react-query";
import { DetailedError } from "@taskhold/api/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { defineChange, registerChanges, runChange } from "./offline-changes.ts";

vi.mock("./feedback.ts", () => ({ changeFailed: vi.fn(), offerUndo: vi.fn() }));

vi.hoisted(() => {
  Object.assign(globalThis, { window: globalThis });
});

const POLL = 5_000;
const MINUTE = 60_000;

const send = vi.fn<(note: string) => Promise<unknown>>();
const saved = vi.fn<() => Promise<string[]>>();

const notesQuery = () =>
  queryOptions({ queryKey: ["todos", "notes"], queryFn: () => saved(), refetchInterval: POLL });
const add = defineChange("todos", "add", {
  idempotent: true,
  ordered: true,
  send: (note: string) => send(note),
  target: () => notesQuery().queryKey,
  apply: (notes, note) => [...notes, note],
});

const serverFailed = () => new DetailedError("Failed", { statusCode: 500 });

let queryClient: QueryClient;
let closePage: () => void;

async function openPage() {
  closePage = new QueryObserver(queryClient, notesQuery()).subscribe(() => {});
  await vi.advanceTimersByTimeAsync(0);
}

const shown = () => queryClient.getQueryData(notesQuery().queryKey);

beforeEach(async () => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  queryClient = new QueryClient();
  registerChanges(queryClient, { add });
  saved.mockResolvedValue(["milk"]);
  await openPage();
});
afterEach(() => {
  closePage();
  vi.useRealTimers();
});

it("keeps a waiting change on the screen while the page polls, reopens or is asked to refetch", async () => {
  send.mockRejectedValue(serverFailed());
  void runChange(queryClient, add, "bread").catch(() => {});
  await vi.advanceTimersByTimeAsync(3 * POLL);
  expect(shown()).toEqual(["milk", "bread"]);

  closePage();
  await openPage();
  expect(shown()).toEqual(["milk", "bread"]);

  await queryClient.invalidateQueries({ queryKey: notesQuery().queryKey });
  expect(shown()).toEqual(["milk", "bread"]);
});

it("shows what the server has as soon as the last change went, and keeps polling after", async () => {
  send.mockRejectedValueOnce(serverFailed()).mockResolvedValue({});
  const sent = runChange(queryClient, add, "bread");
  await vi.advanceTimersByTimeAsync(500);
  saved.mockResolvedValue(["milk", "eggs", "bread"]);
  await vi.advanceTimersByTimeAsync(1_000);
  await sent;
  expect(shown()).toEqual(["milk", "eggs", "bread"]);

  saved.mockResolvedValue(["eggs"]);
  await vi.advanceTimersByTimeAsync(POLL);
  expect(shown()).toEqual(["eggs"]);
});

it("never takes a housemate's news off the screen when it gives up on a change", async () => {
  send.mockImplementation((note) =>
    note === "bread" ? Promise.reject(serverFailed()) : new Promise(() => {}),
  );
  const seen: unknown[] = [];
  const stop = queryClient.getQueryCache().subscribe(() => seen.push(shown()));
  const givenUp = runChange(queryClient, add, "bread").catch(() => "gave up");
  void runChange(queryClient, add, "jam");
  await vi.advanceTimersByTimeAsync(MINUTE);
  saved.mockResolvedValue(["milk", "eggs"]);
  await vi.advanceTimersByTimeAsync(9 * MINUTE);
  stop();

  expect(await givenUp).toBe("gave up");
  expect(shown()).toEqual(["milk", "jam"]);
  expect(seen).not.toContainEqual(expect.arrayContaining(["eggs"]));
});

it("still loads and refreshes the pages a waiting change doesn't touch", async () => {
  const otherPage = { queryKey: ["todos", "other"], queryFn: vi.fn<() => Promise<string>>() };
  send.mockReturnValue(new Promise(() => {}));
  void runChange(queryClient, add, "bread");

  otherPage.queryFn.mockResolvedValue("loaded");
  await queryClient.query(otherPage).catch(noop);
  expect(queryClient.getQueryData(otherPage.queryKey)).toBe("loaded");

  otherPage.queryFn.mockResolvedValue("refreshed");
  await queryClient.query(otherPage).catch(noop);
  expect(queryClient.getQueryData(otherPage.queryKey)).toBe("refreshed");
});
