// Business rules for shopping lists. Every member of a household can see and change all of its
// lists; nobody else can, and a list from another household looks the same as one that doesn't exist.
import type { Executor } from "../../db/db.ts";
import { createOnce } from "../../lib/create-once.ts";
import { sendPush, type SendPush } from "../../lib/push.ts";
import { annotate } from "../../lib/wide-event.ts";
import * as householdsService from "../households/households.service.ts";
import type { HouseholdScope } from "../households/households.service.ts";
import * as boughtItems from "./bought-items.ts";
import * as itemPhotos from "./item-photos.ts";
import * as photosRepo from "./shopping-photos.repo.ts";
import { isAisle, type Aisle } from "./shopping-aisles.ts";
import * as shoppingTrips from "./shopping-trips.ts";
import * as shoppingRepo from "./shopping.repo.ts";
import {
  itemIdTaken,
  itemLimitReached,
  itemNotFound,
  listIdTaken,
  listLimitReached,
  listNotFound,
} from "./shopping.errors.ts";
import { MAX_LISTS } from "./shopping.schema.ts";
import type {
  AddItemInput,
  AisleChoice,
  BoughtItem,
  CreateListInput,
  ShoppingItem,
  ShoppingList,
  ShoppingListSummary,
  ShoppingTrip,
  UpdateItemInput,
} from "./shopping.schema.ts";

// Far above what a household uses; they keep one account from filling the shared database
const MAX_ITEMS_PER_LIST = 500;
// Items moved to another aisle that a household keeps; the oldest go first past this
const MAX_AISLE_CHOICES = 1000;

/** Every write to a household's shopping lists goes through here (see householdWrites) */
const writeShopping = householdsService.householdWrites("shopping");

export async function getLists(userId: string): Promise<ShoppingListSummary[]> {
  const household = await householdsService.getMembershipOf(userId);
  return shoppingRepo.findListsByHousehold(household.id);
}

export function createList(userId: string, input: CreateListInput): Promise<ShoppingList> {
  const id = input.id ?? crypto.randomUUID();
  annotate("shopping", { list_id: id });
  return writeShopping(userId, async (scope) => {
    const { householdId, tx } = scope;
    const { row, created } = await createOnce({
      find: () => shoppingRepo.findList({ householdId, listId: id }, tx),
      check: async () => {
        if ((await shoppingRepo.countLists(householdId, tx)) >= MAX_LISTS) {
          throw listLimitReached();
        }
      },
      insert: () => shoppingRepo.insertList({ id, householdId, name: input.name }, tx),
      taken: listIdTaken,
    });
    if (!created) {
      annotate("shopping", { retried: true });
      return loadList(row, userId, tx);
    }
    scope.changed();
    return { ...row, items: [], trip: null, aisleOrder: null };
  });
}

export async function getList(userId: string, listId: string): Promise<ShoppingList> {
  annotate("shopping", { list_id: listId });
  const household = await householdsService.getMembershipOf(userId);
  const list = await shoppingRepo.findList({ householdId: household.id, listId });
  if (!list) throw listNotFound();
  return loadList(list, userId);
}

/**
 * The household's lists among these ids, each as getList gives it. An id that isn't one of its lists
 * is left out, so one deleted list doesn't keep the others from the app.
 */
export async function getListsWithItems(
  userId: string,
  listIds: readonly string[],
): Promise<ShoppingList[]> {
  const household = await householdsService.getMembershipOf(userId);
  const lists = await loadLists(
    await shoppingRepo.findListsById({ householdId: household.id, listIds }),
    userId,
  );
  annotate("shopping", { list_count: lists.length });
  return lists;
}

/** All the household's lists, oldest first, each as getList gives it */
export async function getFullLists(userId: string): Promise<ShoppingList[]> {
  const household = await householdsService.getMembershipOf(userId);
  return loadLists(await shoppingRepo.findLists(household.id), userId);
}

export async function renameList(userId: string, listId: string, name: string): Promise<void> {
  annotate("shopping", { list_id: listId });
  await writeShopping(userId, async (scope) => {
    const ref = { householdId: scope.householdId, listId };
    if (!(await shoppingRepo.renameList(ref, name, scope.tx))) throw listNotFound();
    scope.changed();
  });
}

/**
 * Puts the list's aisles in the order its shop has them (null: the usual order), or sorts it into
 * aisles or not (null: its items decide, in the app)
 */
export async function setListAisles(
  userId: string,
  listId: string,
  aisles: { aisleOrder: Aisle[] | null } | { sortByAisle: boolean | null },
): Promise<void> {
  annotate("shopping", { list_id: listId });
  await writeShopping(userId, async (scope) => {
    const ref = { householdId: scope.householdId, listId };
    if (!(await shoppingRepo.setListAisles(ref, aisles, scope.tx))) throw listNotFound();
    scope.changed();
  });
}

/**
 * Every item the household keeps in another aisle than its name suggests. The app sorts by them
 * itself, on every list, offline too.
 */
export async function getAisleChoices(userId: string): Promise<AisleChoice[]> {
  const household = await householdsService.getMembershipOf(userId);
  const rows = await shoppingRepo.findAisleChoices(household.id);
  return rows.flatMap(({ name, aisle }) => (isAisle(aisle) ? [{ name, aisle }] : []));
}

/**
 * Keeps an item, by name, in `aisle` on all the household's lists; null lets its name decide again.
 * Sending the same twice changes nothing the second time.
 */
export async function setAisleChoice(
  userId: string,
  input: { name: string; aisle: Aisle | null },
): Promise<void> {
  annotate("shopping", { aisle: input.aisle });
  await writeShopping(userId, async (scope) => {
    const { householdId, tx } = scope;
    const ref = { householdId, name: input.name };
    if (input.aisle === null) {
      if (await shoppingRepo.deleteAisleChoice(ref, tx)) scope.changed();
      return;
    }
    if (await shoppingRepo.saveAisleChoice({ ...ref, aisle: input.aisle }, tx)) {
      await shoppingRepo.trimAisleChoices(householdId, MAX_AISLE_CHOICES, tx);
      scope.changed();
    }
  });
}

/**
 * Deleting a list that's already gone, or isn't the household's, does nothing, so a delete sent
 * twice answers the same both times
 */
export async function deleteList(userId: string, listId: string): Promise<void> {
  annotate("shopping", { list_id: listId });
  await writeShopping(userId, async (scope) => {
    const ref = { householdId: scope.householdId, listId };
    // Its ticked items stay bought, with no list (bought-items.ts, rule 4); its photos go at the
    // next sweep
    await photosRepo.unlinkPhotosOfList(ref, scope.tx);
    if (await shoppingRepo.deleteList(ref, scope.tx)) scope.changed();
  });
}

export function addItem(
  userId: string,
  listId: string,
  input: AddItemInput,
): Promise<ShoppingItem> {
  return writeShopping(userId, async (scope) => {
    const { tx } = scope;
    const list = await findListIn(scope, listId);
    const id = input.id ?? crypto.randomUUID();
    annotate("shopping", { item_id: id });
    const { row, created } = await createOnce({
      find: () => shoppingRepo.findItem({ listId: list.id, itemId: id }, tx),
      check: async () => {
        if ((await shoppingRepo.countItems(list.id, tx)) >= MAX_ITEMS_PER_LIST) {
          throw itemLimitReached();
        }
      },
      insert: () =>
        shoppingRepo.insertItem(
          {
            id,
            listId: list.id,
            name: input.name,
            quantity: input.quantity ?? null,
            addedById: userId,
          },
          tx,
        ),
      taken: itemIdTaken,
      gone: itemNotFound,
    });
    if (!created) return toItem(row);
    scope.changed();
    if (!input.photoId) return toItem(row);
    // Undo of a removed item: its photo comes back with it, if it's still kept
    const ref = { listId: list.id, itemId: id };
    await itemPhotos.restoreItemPhoto(scope, ref, input.photoId);
    return toItem((await shoppingRepo.findItem(ref, tx)) ?? row);
  });
}

export function updateItem(
  userId: string,
  ref: { listId: string; itemId: string },
  changes: UpdateItemInput,
): Promise<ShoppingItem> {
  annotate("shopping", { item_id: ref.itemId, checked: changes.checked });
  return writeShopping(userId, async (scope) => {
    const { householdId, tx } = scope;
    const list = await findListIn(scope, ref.listId);
    const itemRef = { listId: list.id, itemId: ref.itemId };
    // Older apps never send photoId, so their edits leave the photo alone
    if (changes.photoId !== undefined) {
      await itemPhotos.setItemPhoto(scope, itemRef, changes.photoId);
      scope.changed();
    }
    if (!editsMoreThanPhoto(changes)) return readItem(itemRef, tx);
    const checkedAt = Temporal.Now.instant();
    const updated = await shoppingRepo.updateItem(
      itemRef,
      {
        name: changes.name,
        quantity: changes.quantity,
        // Checking records who and when; unchecking clears both
        ...(changes.checked !== undefined && {
          checkedAt: changes.checked ? checkedAt : null,
          checkedById: changes.checked ? userId : null,
        }),
      },
      tx,
    );
    if (!updated) throw itemNotFound();
    await boughtItems.followItem(
      tx,
      householdId,
      {
        ...updated,
        id: ref.itemId,
        listId: list.id,
        checkedAt: changes.checked ? checkedAt : null,
      },
      changes.checked,
    );
    scope.changed();
    return toItem(updated);
  });
}

function editsMoreThanPhoto({ name, quantity, checked }: UpdateItemInput): boolean {
  return name !== undefined || quantity !== undefined || checked !== undefined;
}

async function readItem(ref: { listId: string; itemId: string }, tx: Executor) {
  const item = await shoppingRepo.findItem(ref, tx);
  if (!item) throw itemNotFound();
  return toItem(item);
}

/** Deleting an item that's already gone succeeds, so two people removing it at once both see it go */
export async function deleteItem(
  userId: string,
  ref: { listId: string; itemId: string },
): Promise<void> {
  annotate("shopping", { item_id: ref.itemId });
  await writeShopping(userId, async (scope) => {
    const list = await findListIn(scope, ref.listId);
    // A ticked item stays bought (bought-items.ts, rule 4), and its photo is kept for Undo a while
    const { photoIds } = await shoppingRepo.deleteItem(
      { listId: list.id, itemId: ref.itemId },
      scope.tx,
    );
    await photosRepo.unlinkPhotos(photoIds, scope.tx);
    // Announced even when it was already gone: the other device may have missed that
    scope.changed();
  });
}

/**
 * Removes everything that's been checked off, and takes the caller off the list's trip, or ends it
 * when that was everything on the list (shopping-trips.ts). Returns how many items went.
 */
export async function clearCheckedItems(
  userId: string,
  listId: string,
  { joinedAt }: { joinedAt?: string | undefined } = {},
  send: SendPush = sendPush,
): Promise<number> {
  const cleared = await writeShopping(userId, async (scope) => {
    const { tx } = scope;
    const list = await findListIn(scope, listId);
    // Left first: the trip reads the list as it is before its ticked items go
    const { news } = await shoppingTrips.leave(scope, list, userId, {
      clearing: true,
      joinedAt,
    });
    // What's cleared stays bought (bought-items.ts, rule 4), and its photos are kept for Undo a while
    const { removed, photoIds } = await shoppingRepo.deleteCheckedItems(list.id, tx);
    await photosRepo.unlinkPhotos(photoIds, tx);
    annotate("shopping", { removed_count: removed });
    if (removed > 0) scope.changed();
    return { removed, news };
  });
  if (cleared.news) await shoppingTrips.tell(userId, cleared.news, send);
  return cleared.removed;
}

/**
 * Puts the person on the list's trip (shopping-trips.ts): starts one and tells the household, or
 * joins the one that's running, which tells nobody. Returns the trip.
 */
export async function startTrip(
  userId: string,
  listId: string,
  input: { id: string },
  send: SendPush = sendPush,
): Promise<ShoppingTrip> {
  const { trip, news } = await writeShopping(userId, async (scope) =>
    shoppingTrips.start(scope, await findListIn(scope, listId), userId, input.id),
  );
  const notified = news ? await shoppingTrips.tell(userId, news, send) : 0;
  annotate("shopping", {
    trip_id: trip.id,
    notified: news !== null,
    housemates_notified: notified,
  });
  return trip;
}

/**
 * Takes the person off the list's trip, ending it when they were the last, which tells the
 * household how it went (shopping-trips.ts). Succeeds, doing nothing, when they aren't on it.
 */
export async function endTrip(
  userId: string,
  listId: string,
  send: SendPush = sendPush,
): Promise<void> {
  const done = await writeShopping(userId, async (scope) => {
    const list = await findListIn(scope, listId);
    const { left, news } = await shoppingTrips.leave(scope, list, userId, { clearing: false });
    annotate("shopping", { left_trip: left });
    return news;
  });
  if (done) await shoppingTrips.tell(userId, done, send);
}

export { tellShoppersWhatsNew } from "./shopping-trips.ts";

/** Stores a photo and puts it on the item, in place of any it had (item-photos.ts) */
export function addItemPhoto(
  userId: string,
  ref: itemPhotos.ItemPhotoRef,
  upload: itemPhotos.Upload,
) {
  const photo = itemPhotos.photoFrom(upload);
  return writeShopping(userId, (scope) =>
    itemPhotos.addItemPhoto(scope, userId, ref, { photo, demo: upload.demo }),
  );
}

export { getPhoto, sweepPhotos } from "./item-photos.ts";

/** What the household has bought before, one entry per name (bought-items.ts) */
export async function getPurchaseHistory(userId: string): Promise<BoughtItem[]> {
  const household = await householdsService.getMembershipOf(userId);
  const items = await boughtItems.boughtItems(household.id);
  annotate("shopping", { history_count: items.length });
  return items;
}

/** Removes items from Buy again so they stop being suggested (bought-items.ts) */
export function forgetPurchaseHistory(userId: string, names: readonly string[]): Promise<number> {
  return writeShopping(userId, async (scope) => {
    const removed = await boughtItems.forgetBought(scope.tx, scope.householdId, names);
    annotate("shopping", { forgotten_count: removed });
    if (removed > 0) scope.changed();
    return removed;
  });
}

/** The household's list, inside a write */
async function findListIn(scope: HouseholdScope, listId: string) {
  annotate("shopping", { list_id: listId });
  const list = await shoppingRepo.findList({ householdId: scope.householdId, listId }, scope.tx);
  if (!list) throw listNotFound();
  return list;
}

/** A list with its items and the trip running for it, if any, as this person gets it */
async function loadList(
  list: shoppingRepo.ListRecord,
  viewerId: string,
  executor?: Executor,
): Promise<ShoppingList> {
  const [loaded] = await loadLists([list], viewerId, executor);
  if (!loaded) throw listNotFound();
  annotate("shopping", { item_count: loaded.items.length });
  return loaded;
}

/** These lists, each with its items and running trip, in the same two queries however many */
async function loadLists(
  lists: readonly shoppingRepo.ListRecord[],
  viewerId: string,
  executor?: Executor,
): Promise<ShoppingList[]> {
  const ids = lists.map((list) => list.id);
  const items = await shoppingRepo.findItemsOfAll(ids, executor);
  const trips = await shoppingTrips.runningTrips(ids, viewerId, executor);
  return lists.map((list) => ({
    ...list,
    items: (items.get(list.id) ?? []).map(toItem),
    trip: trips.get(list.id) ?? null,
    // An aisle renamed since the order was saved drops out, and the app puts it back in its usual place
    aisleOrder: list.aisleOrder?.filter(isAisle) ?? null,
  }));
}

const toItem = shoppingRepo.asShownItem;
