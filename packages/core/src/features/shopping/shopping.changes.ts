import { defineChange } from "../../lib/offline-changes.ts";
import { platform } from "../../lib/platform.ts";
import type { PersonSummary } from "../../lib/shared-with.ts";

import type { Category } from "./categories.ts";
import { itemKey } from "./item-entry.ts";
import {
  addItem,
  clearCheckedItems,
  createList,
  deleteItem,
  deleteList,
  forgetHistory,
  renameList,
  setAisle,
  setAisleOrder,
  setSortByAisle,
  updateItem,
  uploadItemPhoto,
  type AisleChoice,
  type ShoppingItem,
  type ShoppingList,
  type ShoppingListSummary,
} from "./shopping.api.ts";
import { aislesQuery, historyQuery, listQuery, listsQuery } from "./shopping.queries.ts";
import { tripAfterClear } from "./clear-ticked.ts";

export type ToggleItem = { listId: string; itemId: string; checked: boolean; by: PersonSummary };
export type ItemChanges = { name?: string; quantity?: string | null; photoId?: string | null };
export type EditItem = { listId: string; itemId: string; changes: ItemChanges };
export type NewItem = {
  listId: string;
  id: string;
  name: string;
  quantity: string | null;
  by: PersonSummary;
};
type ItemRef = { listId: string; itemId: string };
export type ItemPhoto = ItemRef & { photoId: string };
export type NewList = { id: string; name: string };
export type RenameList = { listId: string; name: string };
type RestoreItems = { listId: string; items: ShoppingItem[] };
export type PlaceAisle = { name: string; label: string; aisle: Category | null };
export type SortAisles = { listId: string; order: Category[] | null };
export type SortByAisle = { listId: string; sortByAisle: boolean | null };

const theLists = () => listsQuery().queryKey;

const onList = ({ listId }: { listId: string }) => listQuery(listId).queryKey;

function onItems<Vars>(change: (items: ShoppingItem[], vars: Vars) => ShoppingItem[]) {
  return (list: ShoppingList, vars: Vars): ShoppingList => ({
    ...list,
    items: change(list.items, vars),
  });
}

function updateSummary(
  lists: ShoppingListSummary[] | undefined,
  listId: string,
  change: (summary: ShoppingListSummary) => ShoppingListSummary,
): ShoppingListSummary[] | undefined {
  return lists?.map((summary) => (summary.id === listId ? change(summary) : summary));
}

function syncCounts(
  lists: ShoppingListSummary[] | undefined,
  listId: string,
  list: ShoppingList,
): ShoppingListSummary[] | undefined {
  const itemCount = list.items.length;
  const openCount = list.items.filter((item) => !item.checked).length;
  return updateSummary(lists, listId, (summary) => ({ ...summary, itemCount, openCount }));
}

function shiftCounts(
  lists: ShoppingListSummary[] | undefined,
  listId: string,
  delta: { itemCount: number; openCount: number },
): ShoppingListSummary[] | undefined {
  return updateSummary(lists, listId, (summary) => ({
    ...summary,
    itemCount: Math.max(0, summary.itemCount + delta.itemCount),
    openCount: Math.max(0, summary.openCount + delta.openCount),
  }));
}

function withListCounts(fallback?: { itemCount: number; openCount: number }) {
  return (
    lists: ShoppingListSummary[] | undefined,
    { listId }: { listId: string },
    after: ShoppingList | undefined,
  ) => {
    if (after) return syncCounts(lists, listId, after);
    return fallback ? shiftCounts(lists, listId, fallback) : lists;
  };
}

const restore = defineChange("shopping", "restore", {
  idempotent: true,
  ordered: true,
  send: async ({ listId, items }: RestoreItems) => {
    for (const { id, name, quantity, checked, photoId } of items) {
      await addItem(listId, { id, name, quantity, ...(photoId && { photoId }) });
      if (checked) await updateItem(listId, id, { checked });
    }
  },
  target: onList,
  apply: onItems((current, { items: restored }) => [...restored, ...current]),
  also: (update) => [update(theLists, withListCounts())],
});

const itemName = (list: ShoppingList | undefined, itemId: string) =>
  list?.items.find((item) => item.id === itemId)?.name ?? "an item";

const edit = defineChange("shopping", "edit", {
  idempotent: true,
  ordered: true,
  send: ({ listId, itemId, changes }: EditItem) => updateItem(listId, itemId, changes),
  target: onList,
  describe: ({ itemId }, list) => `Changed ${itemName(list, itemId)}`,
  apply: onItems((current, { itemId, changes }) =>
    current.map((item) => (item.id === itemId ? { ...item, ...changes } : item)),
  ),
});

const withPhoto = (photoId: (vars: ItemRef & { photoId?: string }) => string | null) =>
  onItems((current, vars: ItemRef & { photoId?: string }) =>
    current.map((item) => (item.id === vars.itemId ? { ...item, photoId: photoId(vars) } : item)),
  );

const aisleChange = {
  idempotent: true,
  ordered: true,
  send: ({ name, aisle }: PlaceAisle) => setAisle(name, aisle),
  target: () => aislesQuery().queryKey,
  describe: ({ label, aisle }: PlaceAisle) =>
    aisle ? `Moved ${label} to ${aisle}` : `Put ${label} back in its usual aisle`,
  apply: (current: AisleChoice[], { name, aisle }: PlaceAisle) => [
    ...current.filter((choice) => choice.name !== name),
    ...(aisle ? [{ name, aisle }] : []),
  ],
};
const placeAisle = defineChange("shopping", "aisle", aisleChange);

const orderChange = {
  idempotent: true,
  ordered: true,
  send: ({ listId, order }: SortAisles) => setAisleOrder(listId, order),
  target: onList,
  describe: (_vars: SortAisles, list: ShoppingList | undefined) =>
    `Sorted the aisles of ${list?.name ?? "a list"}`,
  apply: (list: ShoppingList, { order }: SortAisles) => ({ ...list, aisleOrder: order }),
};
const orderAisles = defineChange("shopping", "aisle-order", orderChange);

const SHOWS: Record<string, string> = { true: ": aisles", false: ": A to Z" };
const byAisleChange = {
  idempotent: true,
  ordered: true,
  send: ({ listId, sortByAisle }: SortByAisle) => setSortByAisle(listId, sortByAisle),
  target: onList,
  describe: ({ sortByAisle }: SortByAisle, list: ShoppingList | undefined) =>
    `Changed how ${list?.name ?? "a list"} shows${SHOWS[String(sortByAisle)] ?? ""}`,
  apply: (list: ShoppingList, { sortByAisle }: SortByAisle) => ({ ...list, sortByAisle }),
};
const sortByAisle = defineChange("shopping", "sort-by-aisle", byAisleChange);

export const shoppingChanges = {
  createList: defineChange("shopping", "create-list", {
    idempotent: true,
    ordered: true,
    send: ({ id, name }: NewList) => createList({ id, name }),
    target: theLists,
    describe: ({ name }) => `Made ${name}`,
    apply: (current: ShoppingListSummary[], { id, name }) => [
      ...current,
      { id, name, itemCount: 0, openCount: 0 },
    ],
    also: (update) => [
      update(
        ({ id }) => listQuery(id).queryKey,
        (_current, { id, name }) => ({
          id,
          name,
          items: [],
          trip: null,
          aisleOrder: null,
          sortByAisle: null,
        }),
      ),
    ],
  }),

  renameList: defineChange("shopping", "rename-list", {
    idempotent: true,
    ordered: true,
    send: ({ listId, name }: RenameList) => renameList(listId, name),
    target: onList,
    describe: ({ name }) => `Renamed a list to ${name}`,
    apply: (current, { name }) => ({ ...current, name }),
    also: (update) => [
      update(theLists, (lists, { listId, name }) =>
        updateSummary(lists, listId, (list) => ({ ...list, name })),
      ),
    ],
  }),

  deleteList: defineChange("shopping", "delete-list", {
    idempotent: true,
    ordered: true,
    send: ({ listId }: { listId: string }) => deleteList(listId),
    target: theLists,
    describe: () => "Deleted a list",
    apply: (current, { listId }) => current.filter((list) => list.id !== listId),
    also: (update) => [update(onList, () => undefined)],
  }),

  toggle: defineChange("shopping", "toggle", {
    idempotent: true,
    ordered: true,
    send: ({ listId, itemId, checked }: ToggleItem) => updateItem(listId, itemId, { checked }),
    target: onList,
    describe: ({ itemId, checked }, list) =>
      `${checked ? "Ticked" : "Unticked"} ${list?.items.find((item) => item.id === itemId)?.name ?? "an item"}`,
    apply: onItems((current, { itemId, checked, by }) =>
      current.map((item) =>
        item.id === itemId
          ? {
              ...item,
              checked,
              checkedBy: checked ? by : null,
              checkedAt: checked ? Temporal.Now.instant().toString() : null,
            }
          : item,
      ),
    ),
    also: (update) => [update(theLists, withListCounts())],
  }),

  edit,

  add: defineChange("shopping", "add", {
    idempotent: true,
    ordered: true,
    send: ({ listId, id, name, quantity }: NewItem) => addItem(listId, { id, name, quantity }),
    target: onList,
    describe: ({ name }) => `Added ${name}`,
    apply: onItems((current, { id, name, quantity, by }) => [
      {
        id,
        name,
        quantity,
        checked: false,
        addedBy: by,
        checkedBy: null,
        checkedAt: null,
        createdAt: Temporal.Now.instant().toString(),
        photoId: null,
      },
      ...current,
    ]),
    also: (update) => [update(theLists, withListCounts({ itemCount: 1, openCount: 1 }))],
  }),

  remove: defineChange("shopping", "remove", {
    idempotent: true,
    ordered: true,
    send: ({ listId, itemId }: ItemRef) => deleteItem(listId, itemId),
    target: onList,
    describe: () => "Removed an item",
    apply: onItems((current, { itemId }) => current.filter((item) => item.id !== itemId)),
    also: (update) => [update(theLists, withListCounts({ itemCount: -1, openCount: -1 }))],
    undo: {
      by: restore,
      vars: ({ listId, itemId }, before) => {
        const item = before?.items.find((candidate) => candidate.id === itemId);
        return item ? { listId, items: [item] } : null;
      },
    },
  }),

  clearChecked: defineChange("shopping", "clear-checked", {
    idempotent: true,
    ordered: true,
    send: ({ listId, joinedAt }: { listId: string; shopperId?: string; joinedAt?: string }) =>
      clearCheckedItems(listId, joinedAt),
    target: onList,
    describe: () => "Cleared ticked items",
    apply: (list, { shopperId, joinedAt }) => ({
      ...list,
      items: list.items.filter((item) => !item.checked),
      ...(shopperId !== undefined && { trip: tripAfterClear(list, { shopperId, joinedAt }) }),
    }),
    also: (update) => [update(theLists, withListCounts())],
    undo: {
      by: restore,
      vars: ({ listId }, before) => {
        const checked = before?.items.filter((item) => item.checked) ?? [];
        return checked.length > 0 ? { listId, items: checked } : null;
      },
    },
  }),

  forgetHistory: defineChange("shopping", "forget-history", {
    idempotent: true,
    ordered: true,
    send: ({ names }: { names: string[] }) => forgetHistory(names),
    target: () => historyQuery().queryKey,
    describe: ({ names }) => `Hid ${names[0] ?? "an item"} from Buy again`,
    apply: (current, { names }) => {
      const forgotten = new Set(names.map(itemKey));
      return current.filter((item) => !forgotten.has(itemKey(item.name)));
    },
  }),

  moveToAisle: defineChange("shopping", "move-to-aisle", {
    ...aisleChange,
    undo: {
      by: placeAisle,
      vars: ({ name, label }, before) =>
        before
          ? { name, label, aisle: before.find((choice) => choice.name === name)?.aisle ?? null }
          : null,
    },
  }),

  sortAisles: defineChange("shopping", "sort-aisles", {
    ...orderChange,
    undo: {
      by: orderAisles,
      vars: ({ listId }, before) => ({ listId, order: before?.aisleOrder ?? null }),
    },
  }),

  switchAisles: defineChange("shopping", "switch-aisles", {
    ...byAisleChange,
    undo: {
      by: sortByAisle,
      vars: ({ listId }, before) => ({ listId, sortByAisle: before?.sortByAisle ?? null }),
    },
  }),

  addPhoto: defineChange("shopping", "photo", {
    idempotent: true,
    ordered: true,
    send: async ({ listId, itemId, photoId }: ItemPhoto) => {
      const photo = await platform().photos.get(photoId);
      if (!photo) throw new Error("The photo isn't on this device anymore");
      return uploadItemPhoto({ listId, itemId, photoId }, photo);
    },
    target: onList,
    describe: ({ itemId }, list) => `Added a photo to ${itemName(list, itemId)}`,
    apply: withPhoto(({ photoId }) => photoId ?? null),
    failure: "Couldn't save the photo. Try adding it again.",
  }),

  removePhoto: defineChange("shopping", "remove-photo", {
    idempotent: true,
    ordered: true,
    send: ({ listId, itemId }: ItemRef) => updateItem(listId, itemId, { photoId: null }),
    target: onList,
    describe: ({ itemId }, list) => `Removed the photo of ${itemName(list, itemId)}`,
    apply: withPhoto(() => null),
  }),

  placeAisle,
  orderAisles,
  sortByAisle,
  restore,
};
