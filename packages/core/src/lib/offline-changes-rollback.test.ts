import {
  QueryClient,
  dehydrate,
  hydrate,
  onlineManager,
  queryOptions,
  type DehydratedState,
} from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { changeFailed } from "./feedback.ts";
import { dehydrateOptions } from "./offline-cache.ts";
import { defineChange, registerChanges, runChange } from "./offline-changes.ts";

vi.mock("./feedback.ts", () => ({ changeFailed: vi.fn(), offerUndo: vi.fn() }));

const send = vi.fn<(note: string) => Promise<unknown>>();

const notesQuery = () =>
  queryOptions({
    queryKey: ["todos", "notes"],
    queryFn: (): Promise<string[]> => Promise.resolve([]),
  });
const countQuery = () =>
  queryOptions({
    queryKey: ["todos", "count"],
    queryFn: (): Promise<number> => Promise.resolve(0),
  });
const pageQuery = (note: string) =>
  queryOptions({
    queryKey: ["todos", "page", note],
    queryFn: (): Promise<string[]> => Promise.resolve([]),
  });

const changes = {
  add: defineChange("todos", "add", {
    idempotent: true,
    ordered: true,
    send: (note: string) => send(note),
    target: () => notesQuery().queryKey,
    apply: (notes, note) => [...notes, note],
    also: (update) => [
      update(
        () => countQuery().queryKey,
        (count, _note, after) => after?.length ?? count,
      ),
      update(
        (note) => pageQuery(note).queryKey,
        () => [],
      ),
    ],
  }),
  write: defineChange("todos", "write", {
    idempotent: true,
    ordered: true,
    send: ({ line }: { note: string; line: string }) => send(line),
    target: ({ note }) => pageQuery(note).queryKey,
    apply: (lines, { line }) => [...lines, line],
    also: (update) => [
      update(
        () => countQuery().queryKey,
        (count) => (count === undefined ? undefined : count + 10),
      ),
    ],
  }),
};

function appClient() {
  const queryClient = new QueryClient();
  registerChanges(queryClient, changes);
  return queryClient;
}

function openApp() {
  const queryClient = appClient();
  queryClient.setQueryData(notesQuery().queryKey, ["milk"]);
  queryClient.setQueryData(countQuery().queryKey, 1);
  return queryClient;
}

function shown(queryClient: QueryClient) {
  return {
    notes: queryClient.getQueryData(notesQuery().queryKey),
    count: queryClient.getQueryData(countQuery().queryKey),
  };
}

function restarted(queryClient: QueryClient) {
  const parse: (saved: string) => DehydratedState = JSON.parse;
  const next = appClient();
  hydrate(next, parse(JSON.stringify(dehydrate(queryClient, dehydrateOptions))));
  return next;
}

function reconnect(queryClient: QueryClient) {
  onlineManager.setOnline(true);
  return queryClient.resumePausedMutations();
}

const refusing =
  (...refused: string[]) =>
  (note: string) =>
    refused.includes(note) ? Promise.reject(new Error(`No ${note}`)) : Promise.resolve({});

const savedByOlderApp = (note: string, previous: string[]) => ({
  mutationKey: changes.add.key,
  meta: { idempotent: true },
  scope: { id: "todos-ordered" },
  state: {
    context: { previous, rollbacks: [null, null] },
    data: undefined,
    error: null,
    failureCount: 0,
    failureReason: null,
    isPaused: true,
    status: "pending" as const,
    variables: note,
    submittedAt: 0,
  },
});

beforeEach(() => {
  vi.resetAllMocks();
  onlineManager.setOnline(false);
});
afterEach(() => {
  onlineManager.setOnline(true);
});

describe("changes the API turns down", () => {
  it("all leave the screen when several waited, not only the last", async () => {
    const queryClient = openApp();
    send.mockImplementation(refusing("bread", "eggs"));
    const sent = ["bread", "eggs"].map((note) => runChange(queryClient, changes.add, note));
    await vi.waitFor(() =>
      expect(shown(queryClient)).toEqual({ notes: ["milk", "bread", "eggs"], count: 3 }),
    );

    void reconnect(queryClient);
    await Promise.allSettled(sent);

    expect(shown(queryClient)).toEqual({ notes: ["milk"], count: 1 });
  });

  it("leave the ones waiting behind them on the screen", async () => {
    const queryClient = openApp();
    send.mockImplementation((note) =>
      note === "bread" ? Promise.reject(new Error("No bread")) : new Promise(() => {}),
    );
    const bread = runChange(queryClient, changes.add, "bread");
    void runChange(queryClient, changes.add, "eggs");
    await vi.waitFor(() => expect(queryClient.isMutating()).toBe(2));

    void reconnect(queryClient);
    await expect(bread).rejects.toThrow("No bread");

    expect(shown(queryClient)).toEqual({ notes: ["milk", "eggs"], count: 2 });
  });

  it("count a waiting change once when it only shares a number with the one turned down", async () => {
    const queryClient = openApp();
    queryClient.setQueryData(pageQuery("milk").queryKey, ["semi-skimmed"]);
    send.mockImplementation((note) =>
      note === "bread" ? Promise.reject(new Error("No bread")) : new Promise(() => {}),
    );
    const bread = runChange(queryClient, changes.add, "bread");
    void runChange(queryClient, changes.write, { note: "milk", line: "2 litres" });
    await vi.waitFor(() => expect(queryClient.isMutating()).toBe(2));

    void reconnect(queryClient);
    await expect(bread).rejects.toThrow("No bread");

    expect(shown(queryClient)).toEqual({ notes: ["milk"], count: 11 });
    expect(queryClient.getQueryData(pageQuery("milk").queryKey)).toEqual([
      "semi-skimmed",
      "2 litres",
    ]);
  });

  it("take what was written on them along, when the page they opened never came to be", async () => {
    const queryClient = openApp();
    send.mockImplementation(refusing("bread", "sourdough"));
    const sent = [
      runChange(queryClient, changes.add, "bread"),
      runChange(queryClient, changes.write, { note: "bread", line: "sourdough" }),
    ];
    await vi.waitFor(() =>
      expect(queryClient.getQueryData(pageQuery("bread").queryKey)).toEqual(["sourdough"]),
    );

    void reconnect(queryClient);
    await Promise.allSettled(sent);

    expect(queryClient.getQueryData(pageQuery("bread").queryKey)).toBeUndefined();
    expect(shown(queryClient)).toEqual({ notes: ["milk"], count: 1 });
  });

  it("leave the screen with a notice after the app restarted, too", async () => {
    const before = openApp();
    void runChange(before, changes.add, "bread");
    void runChange(before, changes.add, "eggs");
    await vi.waitFor(() => expect(before.isMutating()).toBe(2));

    const queryClient = restarted(before);
    expect(shown(queryClient)).toEqual({ notes: ["milk", "bread", "eggs"], count: 3 });
    send.mockImplementation(refusing("bread"));
    await reconnect(queryClient);

    expect(changeFailed).toHaveBeenCalledOnce();
    expect(shown(queryClient)).toEqual({ notes: ["milk", "eggs"], count: 2 });
    expect(queryClient.getQueryData(pageQuery("bread").queryKey)).toBeUndefined();
  });

  it("leave the screen with a notice when an earlier version of the app saved them", async () => {
    const queryClient = appClient();
    queryClient.setQueryData(notesQuery().queryKey, ["milk", "bread", "eggs"]);
    hydrate(queryClient, {
      queries: [],
      mutations: [savedByOlderApp("bread", ["milk"]), savedByOlderApp("eggs", ["milk", "bread"])],
    });
    send.mockImplementation(refusing("bread", "eggs"));
    await reconnect(queryClient);

    expect(changeFailed).toHaveBeenCalledTimes(2);
    expect(shown(queryClient).notes).toEqual(["milk"]);
  });
});
