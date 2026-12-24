// Every change people make to the household's lists and their items (see lib/offline-changes.ts). Everything a change
// needs travels in its variables, which are saved with it on the device; their shape is part of
// what a phone may still have waiting, so change it only with care.
import { defineChange } from "@/lib/offline-changes.ts";
import { photoStore } from "@/lib/photo-store.ts";
import type { PersonSummary } from "@/lib/shared-with.ts";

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

export type ToggleItem = { listId: string; itemId: string; checked: boolean; by: PersonSummary };
/** `photoId` only links a photo the household keeps (Undo of Remove photo); older apps never send it */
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
/** The photo waits in photo-store.ts under its id until it's uploaded */
export type ItemPhoto = ItemRef & { photoId: string };
export type NewList = { id: string; name: string };
export type RenameList = { listId: string; name: string };
type RestoreItems = { listId: string; items: ShoppingItem[] };
/** `name` as itemKey has it; `label` as the person typed it, for what the change says */
export type PlaceAisle = { name: string; label: string; aisle: Category | null };
/** Null goes back to the usual order */
export type SortAisles = { listId: string; order: Category[] | null };
/** Whether the list sorts into aisles; null leaves it to its items */
export type SortByAisle = { listId: string; sortByAisle: boolean | null };

export type ClearChecked = { listId: string; shopperId?: string; itemIds?: string[] };

/** Whether clearing takes this item: a ticked one, among `itemIds` when the change names them */
const isCleared = (item: ShoppingItem, itemIds: string[] | undefined) =>
  item.checked && (itemIds?.includes(item.id) ?? true);

/** The household's lists, where making and deleting one shows */
const theLists = () => listsQuery().queryKey;

/** Every change to an item shows on the list it's on */
const onList = ({ listId }: { listId: string }) => listQuery(listId).queryKey;

/** Changes a list's items, leaving the rest of the list as it is */
function onItems<Vars>(change: (items: ShoppingItem[], vars: Vars) => ShoppingItem[]) {
  return (list: ShoppingList, vars: Vars): ShoppingList => ({
    ...list,
    items: change(list.items, vars),
  });
}

/** Updates one list's summary in the cached overview, leaving other lists untouched */
function updateSummary(
  lists: ShoppingListSummary[] | undefined,
  listId: string,
  change: (summary: ShoppingListSummary) => ShoppingListSummary,
): ShoppingListSummary[] | undefined {
  return lists?.map((summary) => (summary.id === listId ? change(summary) : summary));
}

/** Keeps the overview and sidebar counts in step with the updated list */
function syncCounts(
  lists: ShoppingListSummary[] | undefined,
  listId: string,
  list: ShoppingList,
): ShoppingListSummary[] | undefined {
  const itemCount = list.items.length;
  const openCount = list.items.filter((item) => !item.checked).length;
  return updateSummary(lists, listId, (summary) => ({ ...summary, itemCount, openCount }));
}

/** Adjusts overview counts when the list itself isn't cached (e.g. quick-adding from the overview) */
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

/** Keeps the overview counts in step after an item change, with an optional fallback when uncached */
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

// Puts removed items back as they were, keeping their ids so open screens still match
const restore = defineChange("shopping", "restore", {
  idempotent: true,
  ordered: true,
  send: async ({ listId, items }: RestoreItems) => {
    // An item saved by an app from before photos has no photoId
    for (const { id, name, quantity, checked, photoId } of items) {
      await addItem(listId, { id, name, quantity, ...(photoId && { photoId }) });
      if (checked) await updateItem(listId, id, { checked });
    }
  },
  target: onList,
  apply: onItems((current, { items: restored }) => [...restored, ...current]),
  also: (update) => [update(theLists, withListCounts())],
});

/** The name of the item a change is about, for the list of changes waiting to sync */
const itemName = (list: ShoppingList | undefined, itemId: string) =>
  list?.items.find((item) => item.id === itemId)?.name ?? "an item";

// Sends only the fields that changed, so a housemate's edit to the other one stays. Ordered, so
// it can't arrive after its item was removed.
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

/** Sets one item's photo, leaving the rest of the list as it is */
const withPhoto = (photoId: (vars: ItemRef & { photoId?: string }) => string | null) =>
  onItems((current, vars: ItemRef & { photoId?: string }) =>
    current.map((item) => (item.id === vars.itemId ? { ...item, photoId: photoId(vars) } : item)),
  );

// Moving an item to another aisle on every list, or back to where its name puts it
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

// A list's aisles in its shop's order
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

// Whether a list sorts into aisles or is a plain list, for everyone
const SHOWS: Record<string, string> = { true: ": aisles", false: ": A to Z" };
const byAisleChange = {
  idempotent: true,
  ordered: true,
  send: ({ listId, sortByAisle }: SortByAisle) => setSortByAisle(listId, sortByAisle),
  target: onList,
  // Null: the list goes back to its items, which the waiting list needn't spell out
  describe: ({ sortByAisle }: SortByAisle, list: ShoppingList | undefined) =>
    `Changed how ${list?.name ?? "a list"} shows${SHOWS[String(sortByAisle)] ?? ""}`,
  apply: (list: ShoppingList, { sortByAisle }: SortByAisle) => ({ ...list, sortByAisle }),
};
const sortByAisle = defineChange("shopping", "sort-by-aisle", byAisleChange);

export const shoppingChanges = {
  // The id comes from the app, so the API ignores a second copy. Ordered, so the list is there
  // before the items added to it straight after.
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
    // The new list opens before the API has it, offline too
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

  // Renaming to the same name twice does the same as once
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

  // A second delete does the same as the first, so this is kept across a restart. Ordered, so
  // changes made to the list before it went don't arrive after.
  deleteList: defineChange("shopping", "delete-list", {
    idempotent: true,
    ordered: true,
    send: ({ listId }: { listId: string }) => deleteList(listId),
    target: theLists,
    describe: () => "Deleted a list",
    apply: (current, { listId }) => current.filter((list) => list.id !== listId),
    also: (update) => [update(onList, () => undefined)],
  }),

  // Ordered, so a tick and its untick arrive as they were made, and never before the item's add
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

  // The id comes from the app, so the API ignores a second copy. Ordered, so a tick or edit made
  // straight after can't arrive first.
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

  // A second delete does the same as the first, so on a weak signal it's sent again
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
    // `shopperId` is who cleared: the API ends their trip on the list too, so it ends here at once.
    // Changes saved by older apps don't carry it, and leave the trip to the next refetch.
    // `itemIds` are the ticked items the person saw, so sent late it leaves what a housemate ticked
    // since. Without them (saved by an older app) every ticked item goes, as it did then.
    send: ({ listId, itemIds }: ClearChecked) => clearCheckedItems(listId, itemIds),
    target: onList,
    describe: () => "Cleared ticked items",
    apply: (list, { shopperId, itemIds }) => ({
      ...list,
      items: list.items.filter((item) => !isCleared(item, itemIds)),
      ...(shopperId !== undefined && list.trip?.shopper?.id === shopperId && { trip: null }),
    }),
    also: (update) => [update(theLists, withListCounts())],
    undo: {
      by: restore,
      vars: ({ listId, itemIds }, before) => {
        const checked = before?.items.filter((item) => isCleared(item, itemIds)) ?? [];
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

  // With Undo, which puts back the aisle it had before
  moveToAisle: defineChange("shopping", "move-to-aisle", {
    ...aisleChange,
    undo: {
      by: placeAisle,
      // Without the household's choices on the device, what it was isn't known: no Undo, rather
      // than one that would throw away a move made earlier
      vars: ({ name, label }, before) =>
        before
          ? { name, label, aisle: before.find((choice) => choice.name === name)?.aisle ?? null }
          : null,
    },
  }),

  // With Undo, which puts back the order it had before. A list cached by an older app has none.
  sortAisles: defineChange("shopping", "sort-aisles", {
    ...orderChange,
    undo: {
      by: orderAisles,
      vars: ({ listId }, before) => ({ listId, order: before?.aisleOrder ?? null }),
    },
  }),

  // With Undo, which puts back what the list had: a choice, or none. A list cached by an older app
  // has no field, which reads as none.
  switchAisles: defineChange("shopping", "switch-aisles", {
    ...byAisleChange,
    undo: {
      by: sortByAisle,
      vars: ({ listId }, before) => ({ listId, sortByAisle: before?.sortByAisle ?? null }),
    },
  }),

  // The photo was put in photo-store.ts as it was taken; this uploads it from there, once there's
  // a connection. Sending it twice stores one photo, so it's kept while it's on its way.
  addPhoto: defineChange("shopping", "photo", {
    idempotent: true,
    ordered: true,
    send: async ({ listId, itemId, photoId }: ItemPhoto) => {
      const photo = await photoStore.get(photoId);
      // Storage cleared since it was taken: nothing left to send
      if (!photo) throw new Error("The photo isn't on this device anymore");
      return uploadItemPhoto({ listId, itemId, photoId }, photo);
    },
    target: onList,
    describe: ({ itemId }, list) => `Added a photo to ${itemName(list, itemId)}`,
    apply: withPhoto(({ photoId }) => photoId ?? null),
    failure: "Couldn't save the photo. Try adding it again.",
  }),

  // The API keeps the photo a while, so the sheet's Undo can link it again (edit, with photoId)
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
