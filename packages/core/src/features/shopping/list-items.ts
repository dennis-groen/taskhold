import type { PersonSummary } from "../../lib/shared-with.ts";

import type { ShoppingItem, ShoppingList, ShoppingListSummary } from "./shopping.api.ts";

type AddedItem = Pick<ShoppingItem, "id" | "name" | "quantity"> & { by: PersonSummary };
type EditedFields = Partial<Pick<ShoppingItem, "name" | "quantity" | "photoId">>;

export type ItemMove =
  | { kind: "add"; item: AddedItem; at: string }
  | { kind: "tick"; itemId: string; checked: boolean; by: PersonSummary; at: string }
  | { kind: "edit"; itemId: string; changes: EditedFields }
  | { kind: "remove"; itemId: string }
  | { kind: "clear-ticked" }
  | { kind: "restore"; items: ShoppingItem[] }
  | { kind: "photo"; itemId: string; photoId: string | null };

type Counts = Pick<ShoppingListSummary, "itemCount" | "openCount">;

const changing = (
  items: ShoppingItem[],
  itemId: string,
  change: (item: ShoppingItem) => ShoppingItem,
) => items.map((item) => (item.id === itemId ? change(item) : item));

function movedItems(items: ShoppingItem[], move: ItemMove): ShoppingItem[] {
  switch (move.kind) {
    case "add": {
      const { id, name, quantity, by } = move.item;
      const added: ShoppingItem = {
        id,
        name,
        quantity,
        checked: false,
        addedBy: by,
        checkedBy: null,
        checkedAt: null,
        createdAt: move.at,
        photoId: null,
      };
      return [added, ...items];
    }
    case "tick": {
      const { checked, by, at } = move;
      return changing(items, move.itemId, (item) => ({
        ...item,
        checked,
        checkedBy: checked ? by : null,
        checkedAt: checked ? at : null,
      }));
    }
    case "edit":
      return changing(items, move.itemId, (item) => ({ ...item, ...move.changes }));
    case "remove":
      return items.filter((item) => item.id !== move.itemId);
    case "clear-ticked":
      return items.filter((item) => !item.checked);
    case "restore":
      return [...move.items, ...items];
    case "photo":
      return changing(items, move.itemId, (item) => ({ ...item, photoId: move.photoId }));
  }
}

export function itemsAfter(list: ShoppingList, move: ItemMove): ShoppingList {
  return { ...list, items: movedItems(list.items, move) };
}

function countsOf(list: ShoppingList): Counts {
  return {
    itemCount: list.items.length,
    openCount: list.items.filter((item) => !item.checked).length,
  };
}

function shiftWithout(move: ItemMove, before: ShoppingList | undefined): Counts | null {
  if (move.kind === "add") return { itemCount: 1, openCount: 1 };
  if (move.kind === "remove") {
    const removed = before?.items.find((item) => item.id === move.itemId);
    if (before && !removed) return null;
    return { itemCount: -1, openCount: removed?.checked ? 0 : -1 };
  }
  if (move.kind === "clear-ticked" && before) {
    return { itemCount: -before.items.filter((item) => item.checked).length, openCount: 0 };
  }
  return null;
}

export function summaryAfter(
  summary: ShoppingListSummary,
  move: ItemMove,
  { before, after }: { before?: ShoppingList | undefined; after?: ShoppingList | undefined },
): ShoppingListSummary {
  if (after) return { ...summary, ...countsOf(after) };
  const shift = shiftWithout(move, before);
  if (!shift) return summary;
  return {
    ...summary,
    itemCount: Math.max(0, summary.itemCount + shift.itemCount),
    openCount: Math.max(0, summary.openCount + shift.openCount),
  };
}
