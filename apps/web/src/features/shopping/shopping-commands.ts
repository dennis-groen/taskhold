// What each thing a person does to a shopping list, or to the household's lists, sends, and what
// the toast after it says. Each reads the list on the device, does nothing when there's nothing to
// act on, sends only what changed, and runs the change (shopping.changes.ts). Putting things on a
// list is list-entry.ts's. The hooks only hand this the QueryClient; components show the outcome.
import type { QueryClient } from "@tanstack/react-query";

import { notify } from "@/lib/feedback.ts";
import { startChange } from "@/lib/offline-changes.ts";
import { photoStore } from "@/lib/photo-store.ts";
import { shrinkImage } from "@/lib/shrink-image.ts";
import { summaryOf, type PersonSummary } from "@/lib/shared-with.ts";

import { aislesFor, cachedAisles, isUsualOrder, walkingOrder } from "./aisles.ts";
import { categorize, type Category } from "./categories.ts";
import { itemKey } from "./item-entry.ts";
import { holdPhoto } from "./item-photos.ts";
import type { ShoppingItem } from "./shopping.api.ts";
import { shoppingChanges, type ItemChanges } from "./shopping.changes.ts";
import { aislesQuery, listQuery, photoQuery } from "./shopping.queries.ts";
import { aisleChoiceFor } from "./plain-lists.ts";
import { namesOf } from "./shopping-items.ts";
import { closeTripNews, rememberTripHere } from "./shopping-trip.ts";

/** An item's fields as the edit sheet has them, and the aisle picked for it, if one was */
export type ItemInput = { name: string; quantity: string | null; aisle?: Category };

/** Whether a picked photo went on the item, or couldn't be read (shrink-image.ts) */
export type PhotoAdded = "added" | "unreadable";

export type ListCommands = {
  /** Ticks or unticks it, as the viewer */
  toggle: (itemId: string, checked: boolean) => void;
  /** Sends only the fields that differ from `item`, and nothing when none do */
  edit: (item: ShoppingItem, input: ItemInput) => void;
  /** Removes it, with Undo */
  remove: (itemId: string) => void;
  /** Takes the ticked items off the list, with Undo, and ends the viewer's trip on it */
  clearChecked: () => void;
  /** Puts the list's aisles in this order, with Undo; nothing when it's the order they're in */
  sortAisles: (order: readonly Category[]) => void;
  /**
   * Turns aisles off on a list that has them, or on on a plain list, for everyone, with Undo.
   * Stores no choice when the items say the same, so the list follows them again.
   */
  switchAisles: () => void;
  /**
   * Shrinks a picked photo and puts it on the item, in place of any it had. It shows at once and is
   * kept on this device, and uploads now or once there's a connection. Nothing changes when the
   * photo can't be read.
   */
  addPhoto: (
    itemId: string,
    picked: Blob,
    shrink?: (photo: Blob) => Promise<Blob>,
  ) => Promise<PhotoAdded>;
  /**
   * Takes the item's photo off. The sheet it's done from offers Undo itself (putPhotoBack), as a
   * toast would cover its Save.
   */
  removePhoto: (itemId: string) => void;
  /** Puts a photo the item had back on it (Undo of Remove photo or Retake), while the API keeps it */
  putPhotoBack: (itemId: string, photoId: string) => void;
};

/** Changing what's on the list `listId`, as `viewer` */
export function listCommands(
  queryClient: QueryClient,
  listId: string,
  viewer: PersonSummary,
): ListCommands {
  const items = (): ShoppingItem[] =>
    queryClient.getQueryData(listQuery(listId).queryKey)?.items ?? [];

  return {
    toggle: (itemId, checked) =>
      startChange(queryClient, shoppingChanges.toggle, {
        listId,
        itemId,
        checked,
        by: summaryOf(viewer),
      }),
    edit: (item, input) => {
      const changes = changedFields(item, input);
      if (Object.keys(changes).length > 0) {
        startChange(queryClient, shoppingChanges.edit, { listId, itemId: item.id, changes });
      }
      if (input.aisle) moveToAisle(queryClient, input.name, input.aisle);
    },
    remove: (itemId) => {
      const item = items().find((candidate) => candidate.id === itemId);
      if (!item) return;
      // Its Undo puts the photo back too, offline included
      if (item.photoId) holdPhoto(item.photoId);
      startChange(
        queryClient,
        shoppingChanges.remove,
        { listId, itemId },
        { message: `${item.name} removed` },
      );
    },
    clearChecked: () => {
      const ticked = items().filter((item) => item.checked);
      if (ticked.length === 0) return;
      // Their Undo puts their photos back too, offline included
      for (const { photoId } of ticked) if (photoId) holdPhoto(photoId);
      // Clearing ends the viewer's own trip (the API does both), and Undo puts back only the items
      const list = queryClient.getQueryData(listQuery(listId).queryKey);
      const endsTrip = list?.trip?.shopper?.id === viewer.id;
      if (endsTrip && list?.trip) {
        rememberTripHere(Temporal.Now.instant());
        void closeTripNews(list.trip.id);
      }
      const finished = ticked.length === items().length;
      startChange(
        queryClient,
        shoppingChanges.clearChecked,
        { listId, shopperId: viewer.id },
        {
          message: clearedMessage(ticked.length, { endsTrip, finished }),
          detail: namesOf(ticked.map((item) => item.name)),
        },
      );
    },
    addPhoto: async (itemId, picked, shrink = shrinkImage) => {
      const photo = await shrink(picked).catch(() => null);
      if (!photo) return "unreadable";
      const item = items().find((candidate) => candidate.id === itemId);
      // Removed by a housemate meanwhile: the sheet it was taken from has closed
      if (!item) return "added";
      if (item.photoId) holdPhoto(item.photoId);
      const photoId = crypto.randomUUID();
      // Held, then kept, before the change runs: its upload reads the photo from here, after a
      // restart too, and a keep pass before the change is on the list mustn't drop it
      holdPhoto(photoId);
      await photoStore.put(photoId, photo);
      queryClient.setQueryData(photoQuery(photoId).queryKey, photo);
      // Undo, for a retake, is the sheet's own (putPhotoBack): a toast would cover its Save
      startChange(queryClient, shoppingChanges.addPhoto, { listId, itemId, photoId });
      return "added";
    },
    removePhoto: (itemId) => {
      const item = items().find((candidate) => candidate.id === itemId);
      if (!item?.photoId) return;
      holdPhoto(item.photoId);
      startChange(queryClient, shoppingChanges.removePhoto, { listId, itemId });
    },
    putPhotoBack: (itemId, photoId) =>
      startChange(queryClient, shoppingChanges.edit, { listId, itemId, changes: { photoId } }),
    switchAisles: () => {
      const list = queryClient.getQueryData(listQuery(listId).queryKey);
      if (!list) return;
      const aisles = cachedAisles(queryClient, list);
      const sorted = !aisles.sorted;
      startChange(
        queryClient,
        shoppingChanges.switchAisles,
        {
          listId,
          // Not held for a trip before the household's moved items are here (aisles.ts)
          sortByAisle: aisleChoiceFor(sorted, list, aisles.of, {
            hold: queryClient.getQueryData(aislesQuery().queryKey) !== undefined,
          }),
        },
        {
          message: `${list.name} shows ${sorted ? "aisles" : "A to Z"} now`,
          detail: "For everyone",
        },
      );
    },
    sortAisles: (order) => {
      const list = queryClient.getQueryData(listQuery(listId).queryKey);
      if (!list) return;
      const current = walkingOrder(list.aisleOrder);
      if (order.every((aisle, i) => aisle === current[i])) return;
      const usual = isUsualOrder(order);
      startChange(
        queryClient,
        shoppingChanges.sortAisles,
        { listId, order: usual ? null : [...order] },
        {
          message: usual
            ? `${list.name} is back in the usual order`
            : `Aisles sorted for ${list.name}`,
        },
      );
    },
  };
}

/**
 * Keeps everything called `name` in `aisle` on every list, with Undo. Nothing when it's there
 * already; the aisle its name points to is saved as no choice at all, so the name decides again.
 */
function moveToAisle(queryClient: QueryClient, name: string, aisle: Category): void {
  // Without the household's choices on the device it can't tell where the item is, so it sends
  const choices = queryClient.getQueryData(aislesQuery().queryKey);
  if (choices && aislesFor(choices, null).of(name) === aisle) return;
  startChange(
    queryClient,
    shoppingChanges.moveToAisle,
    { name: itemKey(name), label: name, aisle: aisle === categorize(name) ? null : aisle },
    { message: `${name} moved to ${aisle}`, detail: "On every list, for everyone" },
  );
}

/** Only what's different from the item, so an edit doesn't undo a housemate's change to the rest */
function changedFields(item: ShoppingItem, input: ItemInput): ItemChanges {
  return {
    ...(input.name !== item.name && { name: input.name }),
    ...(input.quantity !== item.quantity && { quantity: input.quantity }),
  };
}

/** "Cleared 2 ticked items", and on the viewer's trip "Done shopping" or that the trip ended */
function clearedMessage(
  count: number,
  { endsTrip, finished }: { endsTrip: boolean; finished: boolean },
): string {
  const cleared = count === 1 ? "Cleared 1 ticked item" : `Cleared ${count} ticked items`;
  if (!endsTrip) return cleared;
  return finished ? `Done shopping · ${cleared.toLowerCase()}` : `${cleared} · trip ended`;
}

export type ManageListCommands = {
  /** Returns the new list's id, so it can be opened straight away */
  create: (name: string) => string;
  rename: (listId: string, name: string) => void;
  /**
   * Deletes the list for everyone. Call it once the list's page has been left, so the page doesn't
   * look for a list that's gone; `leftItsPage` says so, and they're told it went, since they no
   * longer see it go.
   */
  remove: (list: { id: string; name: string }, options: { leftItsPage: boolean }) => void;
};

/**
 * Making, renaming and deleting lists. They show straight away, wait for a connection and survive
 * a restart; a failure rolls back with a notice.
 */
export function manageListCommands(queryClient: QueryClient): ManageListCommands {
  return {
    create: (name) => {
      const id = crypto.randomUUID();
      startChange(queryClient, shoppingChanges.createList, { id, name });
      return id;
    },
    rename: (listId, name) =>
      startChange(queryClient, shoppingChanges.renameList, { listId, name }),
    remove: (list, { leftItsPage }) => {
      startChange(queryClient, shoppingChanges.deleteList, { listId: list.id });
      if (leftItsPage) notify(`${list.name} deleted`);
    },
  };
}
