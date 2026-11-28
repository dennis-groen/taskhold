// One opening of the Buy again sheet, driven through openBuyAgainSheet with a seeded query client
// and the API mocked, as list-entry.test.ts does: what taps, Enter and "Add all" put on the list,
// what the sheet says and asks of the screen, hiding past buys, and the Undo when it closes.
import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { offerUndo } from "@/lib/feedback.ts";
import { registerChanges } from "@/lib/offline-changes.ts";

import { FOLD_MS, HIDE_UNDO_MS } from "./buy-again-hides.ts";
import { UNDO_MS, openBuyAgainSheet, type SheetEffect } from "./buy-again-sheet.ts";
import type { BuyAgainCatalogItem } from "./buy-again.ts";
import type { BoughtItem, ShoppingItem, ShoppingList } from "./shopping.api.ts";
import { shoppingChanges } from "./shopping.changes.ts";
import { historyQuery, listQuery, listsQuery } from "./shopping.queries.ts";

const api = vi.hoisted(() => ({
  addItem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  updateItem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  deleteItem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  forgetHistory: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock("./shopping.api.ts", () => ({
  ...api,
  createList: vi.fn(),
  renameList: vi.fn(),
  deleteList: vi.fn(),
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

// Milk and Butter are running low; Bread is too, but it's waiting on the list already. Coffee was
// bought recently, and Cookies and Cocoa once, so they're in the aisles.
const history = [
  bought("Milk", 10, 4, 5, "2"),
  bought("Butter", 5, 7, 7),
  bought("Bread", 6, 7, 7),
  bought("Coffee", 4, 14, 3),
  bought("Cookies", 1, 1, 20),
  bought("Cocoa", 1, 1, 30),
];

function item(fields: Partial<ShoppingItem> & Pick<ShoppingItem, "id" | "name">): ShoppingItem {
  return {
    quantity: null,
    checked: false,
    addedBy: me,
    checkedBy: null,
    checkedAt: null,
    createdAt: "2026-11-01T12:00:00Z",
    ...fields,
  };
}

const bread = item({ id: "bread", name: "Bread", quantity: "2" });

function setup(items: ShoppingItem[] = [bread]) {
  const queryClient = new QueryClient();
  registerChanges(queryClient, shoppingChanges);
  const list: ShoppingList = { id: "list", name: "Groceries", items, trip: null };
  queryClient.setQueryData(listQuery("list").queryKey, list);
  queryClient.setQueryData(listsQuery().queryKey, [
    { id: "list", name: "Groceries", itemCount: items.length, openCount: items.length },
  ]);
  queryClient.setQueryData(historyQuery().queryKey, history);
  const sheet = openBuyAgainSheet(queryClient, {
    listId: "list",
    listName: "Groceries",
    viewer: me,
    now,
  });
  const effects: SheetEffect[] = [];
  sheet.effects((effect) => effects.push(effect));
  const said = () =>
    effects.flatMap((effect) => (effect.kind === "announce" ? [effect.message] : []));
  return { queryClient, sheet, effects, said };
}

function shown(queryClient: QueryClient, name: string) {
  return queryClient
    .getQueryData(listQuery("list").queryKey)
    ?.items.find((candidate) => candidate.name === name);
}

function row(sheet: ReturnType<typeof setup>["sheet"], name: string): BuyAgainCatalogItem {
  const { catalog } = sheet.view();
  const found = [
    ...catalog.runningLow,
    ...catalog.sections.flatMap((section) => section.items),
  ].find((candidate) => candidate.name === name);
  if (!found) throw new Error(`${name} isn't in the sheet`);
  return found;
}

/** The changes reach the cache a moment after they're run */
async function settled(queryClient: QueryClient) {
  await vi.waitFor(() => expect(queryClient.isMutating()).toBe(0));
}

beforeEach(() => {
  vi.resetAllMocks();
  api.addItem.mockResolvedValue({});
  api.updateItem.mockResolvedValue({});
  api.deleteItem.mockResolvedValue({});
  api.forgetHistory.mockResolvedValue(1);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("tapping a past buy", () => {
  it("puts it on the list with its usual amount and says so; a second tap takes it back", async () => {
    const { queryClient, sheet, said } = setup();

    sheet.tap(row(sheet, "Milk"));
    await settled(queryClient);
    expect(shown(queryClient, "Milk")).toMatchObject({ quantity: "2", checked: false });
    expect(sheet.view().status("Milk")).toBe("added");

    sheet.tap(row(sheet, "Milk"));
    await settled(queryClient);
    expect(shown(queryClient, "Milk")).toBeUndefined();
    expect(said()).toEqual(["Added 2 Milk to Groceries", "Took Milk off Groceries"]);
  });

  it("keeps Running low where it was, so the row doesn't move under the next tap", async () => {
    const { queryClient, sheet } = setup();
    const before = sheet.view().catalog.runningLow.map((pastBuy) => pastBuy.name);

    sheet.tap(row(sheet, "Milk"));
    await settled(queryClient);

    expect(sheet.view().catalog.runningLow.map((pastBuy) => pastBuy.name)).toEqual(before);
    expect(before).toEqual(["Milk", "Butter", "Bread"]);
  });

  it("never takes off what was on the list before the sheet opened: it lights it up instead", async () => {
    const { queryClient, sheet, effects } = setup();

    sheet.tap(row(sheet, "Bread"));
    await settled(queryClient);

    expect(shown(queryClient, "Bread")).toMatchObject({ quantity: "2", checked: false });
    expect(effects).toEqual([
      { kind: "flash", key: "bread" },
      { kind: "announce", message: "Bread is already on Groceries" },
    ]);
  });

  it("uses an amount typed in the filter", async () => {
    const { queryClient, sheet, said } = setup();

    sheet.type("3 bread");
    sheet.tap(row(sheet, "Bread"));
    await settled(queryClient);

    expect(shown(queryClient, "Bread")?.quantity).toBe("3");
    expect(said()).toEqual(["Bread set to 3"]);
  });

  it("says the list's name as it is now, after a housemate renames it", async () => {
    const { queryClient, sheet, said } = setup();
    queryClient.setQueryData(listQuery("list").queryKey, (list) =>
      list ? { ...list, name: "Weekly shop" } : list,
    );

    sheet.tap(row(sheet, "Butter"));
    await settled(queryClient);

    expect(said()).toEqual(["Added Butter to Weekly shop"]);
  });
});

describe("Enter in the filter", () => {
  it("acts on the one past buy the typed text abbreviates, then clears the filter", async () => {
    const { queryClient, sheet, effects } = setup();

    sheet.type("mil");
    expect(sheet.view().enterKey).toBe("milk");
    sheet.enter();
    await settled(queryClient);

    expect(shown(queryClient, "Milk")).toBeDefined();
    expect(sheet.view().query).toBe("");
    expect(effects).toContainEqual({ kind: "blur-search" });
    expect(effects).toContainEqual({ kind: "reveal", key: "milk" });
  });

  it("asks for more typing when several past buys fit", () => {
    const { sheet, effects } = setup();

    sheet.type("co");
    sheet.enter();

    expect(effects).toEqual([
      { kind: "announce", message: "3 past buys fit. Keep typing to pick one" },
      { kind: "typing-hint", message: "3 fit · keep typing" },
    ]);
    expect(sheet.view().query).toBe("co");
  });

  it("adds what was typed when no past buy has that name, with an Undo bar", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { queryClient, sheet, effects, said } = setup();

    sheet.type("2 tofu");
    expect(sheet.view().addTyped).toMatchObject({ name: "tofu", quantity: "2", enterTarget: true });
    sheet.enter();
    await settled(queryClient);

    expect(shown(queryClient, "tofu")).toMatchObject({ quantity: "2" });
    const bar = sheet.view().undoBar;
    expect(bar?.message).toBe("Added 2 tofu to Groceries");

    bar?.undo();
    await settled(queryClient);
    expect(shown(queryClient, "tofu")).toBeUndefined();
    expect(sheet.view().undoBar).toBeNull();
    expect(said()).toContain("Took tofu off Groceries");
    expect(effects).toContainEqual({ kind: "rescue-focus", from: "undo-bar" });
  });

  it("lets the Undo bar go after a few seconds", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { queryClient, sheet } = setup();

    sheet.type("tofu");
    sheet.addTyped();
    await settled(queryClient);
    vi.advanceTimersByTime(UNDO_MS);

    expect(sheet.view().undoBar).toBeNull();
    expect(sheet.view().lastUndoBar?.message).toBe("Added tofu to Groceries");
  });

  it("acts on the results on screen, even while they lag what's typed", async () => {
    const { queryClient, sheet } = setup();

    // "cof" is typed, but the results still show "mil", where no past buy fits "cof"
    sheet.type("cof");
    expect(sheet.view("mil").enter).toEqual({ kind: "add" });
    sheet.enter("mil");
    await settled(queryClient);

    expect(shown(queryClient, "cof")).toBeDefined();
    expect(shown(queryClient, "Coffee")).toBeUndefined();
  });

  it("does nothing in Edit mode", () => {
    const { sheet } = setup();

    sheet.setEditing(true);
    sheet.type("mil");

    expect(sheet.view().enter).toBeNull();
  });
});

describe("Add all", () => {
  it("adds what's running low and not on the list; pressed again, takes them back", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { queryClient, sheet, said } = setup();
    expect(sheet.view().toAdd.map((pastBuy) => pastBuy.name)).toEqual(["Milk", "Butter"]);

    sheet.addAll();
    await settled(queryClient);
    expect(shown(queryClient, "Milk")).toBeDefined();
    expect(shown(queryClient, "Butter")).toBeDefined();
    expect(sheet.view()).toMatchObject({ bulkUndoActive: true, bulkUndo: { count: 2 } });

    sheet.addAll();
    await settled(queryClient);
    expect(shown(queryClient, "Milk")).toBeUndefined();
    expect(shown(queryClient, "Butter")).toBeUndefined();
    expect(said()).toEqual([
      "Added 2 to Groceries. Press the same button again to undo",
      "Took 2 back off Groceries",
    ]);
  });

  it("stops offering Undo after a few seconds", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { queryClient, sheet, effects } = setup();

    sheet.addAll();
    await settled(queryClient);
    vi.advanceTimersByTime(UNDO_MS);

    expect(sheet.view().bulkUndo).toBeNull();
    expect(effects).toContainEqual({ kind: "rescue-lost-focus" });
  });

  it("goes back to Add all once the undone items are back, and stays that way", async () => {
    const { queryClient, sheet } = setup();
    sheet.addAll();
    await settled(queryClient);

    // Undo puts them back on screen straight away, so the button is "Add all 2" again
    sheet.addAll();
    await settled(queryClient);
    expect(sheet.view()).toMatchObject({
      bulkUndo: null,
      toAdd: [{ name: "Milk" }, { name: "Butter" }],
    });

    // One fewer to add doesn't bring the old Undo back
    sheet.tap(row(sheet, "Milk"));
    await settled(queryClient);
    expect(sheet.view().bulkUndo).toBeNull();
  });

  it("lets a tap end the Undo, so the button doesn't take back more than was meant", async () => {
    const { queryClient, sheet } = setup();

    sheet.addAll();
    await settled(queryClient);
    sheet.tap(row(sheet, "Coffee"));

    expect(sheet.view().bulkUndo).toBeNull();
  });
});

describe("amounts", () => {
  it("steps an item's amount up and down", async () => {
    const { queryClient, sheet } = setup();

    sheet.step(bread, 1);
    await settled(queryClient);
    expect(shown(queryClient, "Bread")?.quantity).toBe("3");

    sheet.step(shown(queryClient, "Bread") ?? bread, -1);
    await settled(queryClient);
    expect(shown(queryClient, "Bread")?.quantity).toBe("2");
  });
});

describe("hiding past buys", () => {
  it("forgets a hidden past buy once its Undo has passed and its row has folded", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { queryClient, sheet, effects, said } = setup();
    sheet.setEditing(true);

    sheet.hide(row(sheet, "Coffee"));
    expect(sheet.view().hidden).toEqual({ coffee: true });
    expect(effects).toContainEqual({ kind: "focus-row", key: "coffee", control: "undo" });
    expect(said()).toEqual(["Coffee hidden from Buy again. Undo is there for a few seconds"]);

    vi.advanceTimersByTime(HIDE_UNDO_MS);
    expect(sheet.view()).toMatchObject({ hidden: {}, folding: { coffee: true } });
    expect(effects).toContainEqual({ kind: "rescue-focus", from: { row: "coffee" } });
    expect(api.forgetHistory).not.toHaveBeenCalled();

    vi.advanceTimersByTime(FOLD_MS);
    await settled(queryClient);
    expect(api.forgetHistory).toHaveBeenCalledWith(["Coffee"]);
    expect(sheet.view().folding).toEqual({});
  });

  it("keeps it when Undo is pressed in time", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { queryClient, sheet, effects, said } = setup();
    sheet.setEditing(true);

    sheet.hide(row(sheet, "Coffee"));
    sheet.undoHide("coffee");
    vi.advanceTimersByTime(HIDE_UNDO_MS + FOLD_MS);
    await settled(queryClient);

    expect(api.forgetHistory).not.toHaveBeenCalled();
    expect(sheet.view().hidden).toEqual({});
    expect(said()).toContain("Coffee is back in Buy again");
    expect(effects).toContainEqual({ kind: "focus-row", key: "coffee", control: "hide" });
  });

  it("forgets hidden past buys at once when Edit mode ends", async () => {
    const { queryClient, sheet } = setup();
    sheet.setEditing(true);

    sheet.hide(row(sheet, "Coffee"));
    sheet.hide(row(sheet, "Cookies"));
    sheet.setEditing(false);
    await settled(queryClient);

    expect(api.forgetHistory).toHaveBeenCalledWith(["Coffee"]);
    expect(api.forgetHistory).toHaveBeenCalledWith(["Cookies"]);
    expect(sheet.view()).toMatchObject({ editing: false, hidden: {} });
  });

  it("leaves a row being hidden out of Add all", () => {
    const { sheet } = setup();
    sheet.setEditing(true);

    sheet.hide(row(sheet, "Butter"));

    expect(sheet.view().toAdd.map((pastBuy) => pastBuy.name)).toEqual(["Milk"]);
  });
});

describe("closing the sheet", () => {
  it("offers one Undo for everything it put on the list, and forgets hidden past buys", async () => {
    const { queryClient, sheet } = setup();
    sheet.tap(row(sheet, "Milk"));
    sheet.tap(row(sheet, "Coffee"));
    sheet.setEditing(true);
    sheet.hide(row(sheet, "Cocoa"));
    await settled(queryClient);

    sheet.close();
    await settled(queryClient);

    expect(api.forgetHistory).toHaveBeenCalledWith(["Cocoa"]);
    expect(offerUndo).toHaveBeenCalledTimes(1);
    expect(vi.mocked(offerUndo).mock.calls[0]?.[0]).toBe("Added 2 to Groceries");

    vi.mocked(offerUndo).mock.calls[0]?.[1]();
    await settled(queryClient);
    expect(shown(queryClient, "Milk")).toBeUndefined();
    expect(shown(queryClient, "Coffee")).toBeUndefined();
  });

  it("offers nothing when what it put there was taken back", async () => {
    const { queryClient, sheet } = setup();
    sheet.tap(row(sheet, "Milk"));
    sheet.tap(row(sheet, "Milk"));
    await settled(queryClient);

    sheet.close();

    expect(offerUndo).not.toHaveBeenCalled();
  });
});
