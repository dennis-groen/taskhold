// The Buy again chips on a list (the dock, the empty-list launchpad, the overview): which chips
// show with what amount, and what a tap or "Add these N" puts on the list. Driven through
// buyAgainChips with a seeded query client and the API mocked, as list-entry.test.ts does.
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { offerUndo } from "@/lib/feedback.ts";
import { registerChanges } from "@/lib/offline-changes.ts";

import { buyAgainChips, type ChipOptions } from "./buy-again-chips.ts";
import { listEntry } from "./list-entry.ts";
import type { BoughtItem, ShoppingItem, ShoppingList } from "./shopping.api.ts";
import { shoppingChanges } from "./shopping.changes.ts";
import { historyQuery, listQuery, listsQuery } from "./shopping.queries.ts";

const api = vi.hoisted(() => ({
  addItem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  updateItem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  deleteItem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock("./shopping.api.ts", () => ({
  ...api,
  createList: vi.fn(),
  renameList: vi.fn(),
  deleteList: vi.fn(),
  forgetHistory: vi.fn(),
  clearCheckedItems: vi.fn(),
  fetchHistory: vi.fn(),
  fetchList: vi.fn(),
  fetchLists: vi.fn(),
}));
vi.mock("@/lib/feedback.ts", () => ({
  changeFailed: vi.fn(),
  offerUndo: vi.fn(),
  inform: vi.fn(),
}));

const me = { id: "me", name: "Me" };
const sam = { id: "sam", name: "Sam Field" };
const now = Temporal.Instant.from("2026-11-05T12:00:00Z");
const daysAgo = (days: number) => now.subtract({ hours: 24 * days }).toString();

/** Bought `trips` times, every `every` days, the last time `last` days ago */
function bought(name: string, trips: number, every: number, last: number, quantity?: string) {
  return {
    name,
    quantity: quantity ?? null,
    trips,
    firstBoughtAt: daysAgo(last + every * (trips - 1)),
    lastBoughtAt: daysAgo(last),
    listIds: [],
    pairedWith: [],
  } satisfies BoughtItem;
}

function item(fields: Partial<ShoppingItem> & Pick<ShoppingItem, "id" | "name">): ShoppingItem {
  return {
    quantity: null,
    checked: false,
    addedBy: me,
    checkedBy: null,
    checkedAt: null,
    createdAt: "2026-11-01T12:00:00Z",
    photoId: null,
    ...fields,
  };
}

// Milk (usually 2), Bread and Butter are all due again
const history = [
  bought("Milk", 10, 4, 5, "2"),
  bought("Bread", 6, 7, 7),
  bought("Butter", 5, 7, 7),
];

function setup(items: ShoppingItem[] = []) {
  const queryClient = new QueryClient();
  registerChanges(queryClient, shoppingChanges);
  const list: ShoppingList = {
    id: "list",
    name: "Groceries",
    items,
    trip: null,
    aisleOrder: null,
    sortByAisle: null,
  };
  queryClient.setQueryData(listQuery("list").queryKey, list);
  queryClient.setQueryData(listsQuery().queryKey, [
    { id: "list", name: "Groceries", itemCount: items.length, openCount: 0 },
  ]);
  queryClient.setQueryData(historyQuery().queryKey, history);
  /** The chips as a component would draw them now */
  const row = (options: Omit<ChipOptions, "now"> = {}) =>
    buyAgainChips(queryClient, "list", me, { now, ...options });
  return { queryClient, row };
}

function onList(queryClient: QueryClient, name: string) {
  return queryClient
    .getQueryData(listQuery("list").queryKey)
    ?.items.find((candidate) => candidate.name === name);
}

/** The changes reach the cache a moment after they're run */
async function settled(queryClient: QueryClient) {
  await vi.waitFor(() => expect(queryClient.isMutating()).toBe(0), { interval: 1 });
}

beforeEach(() => {
  vi.clearAllMocks();
  api.addItem.mockImplementation(async () => ({}));
  api.updateItem.mockImplementation(async () => ({}));
  api.deleteItem.mockImplementation(async () => ({}));
});

describe("the Buy again chips", () => {
  it("offers what's due with its usual amount", () => {
    const { row } = setup();
    expect(row().chips).toEqual([
      { name: "Milk", quantity: "2", added: false },
      { name: "Bread", quantity: null, added: false },
      { name: "Butter", quantity: null, added: false },
    ]);
    expect(row().label).toBe("Buy again");
  });

  it("a tap adds it with its usual amount, and the chip stays put as added", async () => {
    const { queryClient, row } = setup();
    expect(row().tap("Milk")).toMatchObject({ kind: "added", name: "Milk", quantity: "2" });
    await settled(queryClient);
    expect(onList(queryClient, "Milk")).toMatchObject({ quantity: "2", checked: false });
    expect(row().chips[0]).toEqual({ name: "Milk", quantity: "2", added: true });
  });

  it("while typing, the typed amount wins and added chips step aside", async () => {
    const { queryClient, row } = setup();
    row().tap("Bread");
    await settled(queryClient);
    const typing = row({ typed: "3 b" });
    expect(typing.label).toBe("Bought before");
    expect(typing.chips).toEqual([{ name: "Butter", quantity: "3", added: false }]);
    expect(typing.tap("Butter")).toMatchObject({ kind: "added", name: "Butter", quantity: "3" });
  });

  it("a typed tap on something added this visit adds rather than takes back", async () => {
    const { queryClient, row } = setup();
    row().tap("Bread");
    await settled(queryClient);
    // Bread is waiting now, so it isn't offered while typing, and a tap on it settles as "there"
    expect(row({ typed: "bread" }).tap("Bread")).toMatchObject({ kind: "already-there" });
    expect(onList(queryClient, "Bread")).toBeDefined();
  });

  it("asks what to do when the list has it ticked, if the caller asks", () => {
    const milk = item({ id: "milk", name: "Milk", checked: true, checkedBy: sam });
    const { queryClient, row } = setup([milk]);
    const outcome = row({ typed: "mil", onClash: "ask" }).tap("Milk");
    expect(outcome).toMatchObject({
      kind: "clash",
      item: { id: "milk" },
      entry: { name: "Milk", quantity: "2" },
    });
    // The dock's clash card shows it
    expect(listEntry(queryClient, "list", me).clash()).toEqual(outcome);
  });

  it("leaves out what this visit put back on the list, so a tap never ticks it again", async () => {
    const milk = item({ id: "milk", name: "Milk", checked: true, checkedBy: sam });
    const { queryClient, row } = setup([milk]);
    expect(row().tap("Milk")).toMatchObject({ kind: "unticked" });
    await settled(queryClient);
    expect(row().chips.map((chip) => chip.name)).toEqual(["Bread", "Butter"]);
    expect(row().addable).toBe(2);
  });

  it("Add all puts on what isn't added yet, with one Undo for the lot", async () => {
    const { queryClient, row } = setup();
    row().tap("Milk");
    await settled(queryClient);
    expect(row().addable).toBe(2);

    expect(row().addAll()).toHaveLength(2);
    await settled(queryClient);
    expect(onList(queryClient, "Bread")).toBeDefined();
    expect(onList(queryClient, "Butter")).toBeDefined();
    expect(row().addable).toBe(0);
    expect(offerUndo).toHaveBeenCalledExactlyOnceWith("Added 2 to Groceries", expect.any(Function));

    // Undo takes back the two it added, not Milk from before
    const undo = vi.mocked(offerUndo).mock.calls[0]?.[1];
    undo?.();
    await settled(queryClient);
    expect(onList(queryClient, "Bread")).toBeUndefined();
    expect(onList(queryClient, "Butter")).toBeUndefined();
    expect(onList(queryClient, "Milk")).toBeDefined();
  });

  it("Add all covers only the chips shown", async () => {
    const { queryClient, row } = setup();
    row({ limit: 1 }).addAll();
    await settled(queryClient);
    expect(onList(queryClient, "Milk")).toBeDefined();
    expect(onList(queryClient, "Bread")).toBeUndefined();
  });

  it("on a list nothing was bought from yet, offers other lists' regulars when asked to", () => {
    const { queryClient } = setup();
    const elsewhere = history.map((past) => ({ ...past, listIds: ["other"] }));
    const names = () => {
      const row = buyAgainChips(queryClient, "list", me, { now, fromOtherLists: true });
      return { from: row.fromOtherLists, names: row.chips.map((chip) => chip.name).toSorted() };
    };

    queryClient.setQueryData(historyQuery().queryKey, elsewhere);
    expect(buyAgainChips(queryClient, "list", me, { now }).chips).toEqual([]);
    expect(names()).toEqual({ from: true, names: ["Bread", "Butter", "Milk"] });

    // Once something was bought from it, it has regulars of its own to go by
    const own = { ...bought("Screws", 3, 7, 7), listIds: ["list"] };
    queryClient.setQueryData(historyQuery().queryKey, [...elsewhere, own]);
    expect(names()).toEqual({ from: false, names: ["Screws"] });
  });
});
