import type { QueryClient } from "@tanstack/react-query";

import { notify } from "../../lib/feedback.ts";
import { startChange } from "../../lib/offline-changes.ts";
import { summaryOf, type PersonSummary } from "../../lib/shared-with.ts";
import { platform } from "../../lib/platform.ts";

import { aislesFor, cachedAisles, isUsualOrder, walkingOrder } from "./aisles.ts";
import { categorize, type Category } from "./categories.ts";
import { itemKey } from "./item-entry.ts";
import { keepTakenPhoto } from "./item-photos.ts";
import type { ShoppingItem } from "./shopping.api.ts";
import { shoppingChanges, type ItemChanges } from "./shopping.changes.ts";
import { aislesQuery, listQuery } from "./shopping.queries.ts";
import { aisleChoiceFor } from "./plain-lists.ts";
import { namesOf } from "./shopping-items.ts";
import { clearTicked } from "./clear-ticked.ts";
import { closeTripNews, rememberTripHere, tripOf } from "./shopping-trip.ts";

export type ItemInput = { name: string; quantity: string | null; aisle?: Category };

export type PhotoAdded = "added" | "unreadable";

export type ListCommands = {
  toggle: (itemId: string, checked: boolean) => void;
  edit: (item: ShoppingItem, input: ItemInput) => void;
  remove: (itemId: string) => void;
  clearChecked: () => void;
  sortAisles: (order: readonly Category[]) => void;
  switchAisles: () => void;
  addPhoto: (
    itemId: string,
    picked: Blob,
    shrink?: (photo: Blob) => Promise<Blob>,
  ) => Promise<PhotoAdded>;
  removePhoto: (itemId: string) => void;
  putPhotoBack: (itemId: string, photoId: string) => void;
};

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
      startChange(
        queryClient,
        shoppingChanges.remove,
        { listId, itemId },
        { message: `${item.name} removed` },
      );
    },
    clearChecked: () => {
      const list = queryClient.getQueryData(listQuery(listId).queryKey);
      if (!list) return;
      const { ticked, message } = clearTicked(list, viewer.id);
      if (ticked.length === 0) return;
      const { trip, me } = tripOf(list, viewer.id);
      if (trip && me) {
        rememberTripHere(Temporal.Now.instant());
        void closeTripNews(trip.id);
      }
      startChange(
        queryClient,
        shoppingChanges.clearChecked,
        { listId, shopperId: viewer.id, ...(me && { joinedAt: me.joinedAt }) },
        { message, detail: namesOf(ticked.map((item) => item.name)) },
      );
    },
    addPhoto: async (itemId, picked, shrink = platform().shrinkPhoto) => {
      const photo = await shrink(picked).catch(() => null);
      if (!photo) return "unreadable";
      const item = items().find((candidate) => candidate.id === itemId);
      if (!item) return "added";
      const photoId = await keepTakenPhoto(queryClient, photo);
      startChange(queryClient, shoppingChanges.addPhoto, { listId, itemId, photoId });
      return "added";
    },
    removePhoto: (itemId) => {
      const item = items().find((candidate) => candidate.id === itemId);
      if (!item?.photoId) return;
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
        { listId, sortByAisle: aisleChoiceFor(sorted, list, aisles.of) },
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

function moveToAisle(queryClient: QueryClient, name: string, aisle: Category): void {
  const choices = queryClient.getQueryData(aislesQuery().queryKey);
  if (choices && aislesFor(choices, null).of(name) === aisle) return;
  startChange(
    queryClient,
    shoppingChanges.moveToAisle,
    { name: itemKey(name), label: name, aisle: aisle === categorize(name) ? null : aisle },
    { message: `${name} moved to ${aisle}`, detail: "On every list, for everyone" },
  );
}

function changedFields(item: ShoppingItem, input: ItemInput): ItemChanges {
  return {
    ...(input.name !== item.name && { name: input.name }),
    ...(input.quantity !== item.quantity && { quantity: input.quantity }),
  };
}

export type ManageListCommands = {
  create: (name: string) => string;
  rename: (listId: string, name: string) => void;
  remove: (list: { id: string; name: string }, options: { leftItsPage: boolean }) => void;
};

export function manageListCommands(queryClient: QueryClient): ManageListCommands {
  return {
    create: (name) => {
      const id = platform().newId();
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
