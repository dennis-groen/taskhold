// Business rules for shopping lists. Every member of a household can see and change all of its
// lists; nobody else can, and a list from another household looks the same as one that doesn't exist.
import type { Executor } from "../../db/db.ts";
import { createOnce } from "../../lib/create-once.ts";
import { logger } from "../../lib/logger.ts";
import { sendPush, type PushMessage, type SendPush } from "../../lib/push.ts";
import { annotate, describeError } from "../../lib/wide-event.ts";
import * as householdsService from "../households/households.service.ts";
import type { HouseholdScope } from "../households/households.service.ts";
import * as remindersService from "../reminders/reminders.service.ts";
import * as boughtItems from "./bought-items.ts";
import * as itemPhotos from "./item-photos.ts";
import * as photosRepo from "./shopping-photos.repo.ts";
import { isAisle, type Aisle } from "./shopping-aisles.ts";
import * as tripsRepo from "./shopping-trips.repo.ts";
import * as shoppingRepo from "./shopping.repo.ts";
import { doneShopping, firstName, newOnList } from "./trip-news.ts";
import {
  itemIdTaken,
  itemLimitReached,
  itemNotFound,
  listIdTaken,
  listLimitReached,
  listNotFound,
  tripIdTaken,
} from "./shopping.errors.ts";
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
const MAX_LISTS = 50;
const MAX_ITEMS_PER_LIST = 500;
// Items moved to another aisle that a household keeps; the oldest go first past this
const MAX_AISLE_CHOICES = 1000;

// A trip nobody ends stops showing after this long
const TRIP_LASTS = Temporal.Duration.from({ hours: 2 });
// Starting again within this long of a trip that notified doesn't notify again
const QUIET_AFTER_PING = Temporal.Duration.from({ minutes: 30 });
// What's added while someone's out waits this long before it's told, so a burst (Send to list
// adds one item per request) arrives as one push
const NEWS_SETTLES = Temporal.Duration.from({ seconds: 15 });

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
      return loadList(row, tx);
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
  return loadList(list);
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
    return readItem(itemRef, tx);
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
 * Removes everything that's been checked off, and ends the caller's own trip, telling the
 * household how it went. Returns how many items went.
 */
export async function clearCheckedItems(
  userId: string,
  listId: string,
  send: SendPush = sendPush,
): Promise<number> {
  const cleared = await writeShopping(userId, async (scope) => {
    const { tx } = scope;
    const list = await findListIn(scope, listId);
    const now = Temporal.Now.instant();
    const running = await tripsRepo.findRunningTrip(list.id, now.subtract(TRIP_LASTS), tx);
    // The list as the trip ends, before its ticked items go
    const items = await shoppingRepo.findItems(list.id, tx);
    // What's cleared stays bought (bought-items.ts, rule 4), and its photos are kept for Undo a while
    const { removed, photoIds } = await shoppingRepo.deleteCheckedItems(list.id, tx);
    await photosRepo.unlinkPhotos(photoIds, tx);
    // Only the caller's own trip ends: someone at home clearing ticked items mustn't end the shopper's
    const ended = await tripsRepo.endTrips(list.id, now, { shopperId: userId }, tx);
    annotate("shopping", { removed_count: removed });
    if (removed > 0 || ended.length > 0) scope.changed();
    const outcome = tripOutcome(scope, list, { running, ended, items, userId });
    return { removed, outcome };
  });
  if (cleared.outcome) await tellDoneShopping(userId, cleared.outcome, send);
  return cleared.removed;
}

/**
 * Tells the household the person is going shopping for this list. Returns the trip now running:
 * if someone else is already out, that is theirs, and nobody is told again.
 */
export async function startTrip(
  userId: string,
  listId: string,
  input: { id: string },
  send: SendPush = sendPush,
): Promise<ShoppingTrip> {
  annotate("shopping", { trip_id: input.id });
  const now = Temporal.Now.instant();
  const since = now.subtract(TRIP_LASTS);

  const outcome = await writeShopping(userId, async (scope) => {
    const { householdId, tx } = scope;
    const list = await findListIn(scope, listId);
    const base = { list, householdId, notify: false };

    // A retry of a start that already got in answers with the trip as it is now, and tells no one
    const existing = await tripsRepo.findTripById(input.id, tx);
    if (existing) {
      if (existing.householdId !== householdId || existing.listId !== list.id) throw tripIdTaken();
      annotate("shopping", { retried: true });
      const running = await tripsRepo.findRunningTrip(list.id, since, tx);
      const { id, shopper, startedAt } = existing;
      return { ...base, started: running ?? { id, shopper, startedAt } };
    }

    await shoppingRepo.lockList({ householdId, listId: list.id }, tx);
    // Close forgotten trips, so the one-running-per-list index lets a new one in
    await tripsRepo.endTrips(list.id, now, { startedBefore: since }, tx);
    const running = await tripsRepo.findRunningTrip(list.id, since, tx);
    if (running) return { ...base, started: running };

    const shouldNotify = !(await tripsRepo.wasNotifiedSince(
      list.id,
      now.subtract(QUIET_AFTER_PING),
      tx,
    ));
    await tripsRepo.insertTrip(
      { id: input.id, householdId, listId: list.id, shopperId: userId, notified: shouldNotify },
      tx,
    );
    scope.changed();
    const trip = await tripsRepo.findRunningTrip(list.id, since, tx);
    return { ...base, notify: shouldNotify, started: trip };
  });
  const { list, householdId, notify, started } = outcome;
  if (!started) throw tripIdTaken();

  let notified = 0;
  if (notify) {
    const first = firstName(started.shopper?.name);
    try {
      notified = await remindersService.tellHousemates(
        {
          householdId,
          exceptUserId: userId,
          message: {
            title: `${first} is going shopping`,
            body: `Need anything? Add it to ${list.name}.`,
            url: `/lists/${list.id}`,
            tag: `shopping-trip-${list.id}`,
          },
        },
        send,
      );
    } catch (err) {
      // The trip has started even if a push service is down
      logger.warn(
        { component: "shopping", list_id: list.id, error: describeError(err) },
        "Couldn't tell the household about a shopping trip",
      );
    }
  }
  annotate("shopping", { notified: notify, housemates_notified: notified });
  return started;
}

/**
 * Ends the list's trip, whoever started it. Ending one that's already gone succeeds. When the
 * shopper ends their own, the household hears how it went.
 */
export async function endTrip(
  userId: string,
  listId: string,
  send: SendPush = sendPush,
): Promise<void> {
  const done = await writeShopping(userId, async (scope) => {
    const list = await findListIn(scope, listId);
    const now = Temporal.Now.instant();
    const running = await tripsRepo.findRunningTrip(list.id, now.subtract(TRIP_LASTS), scope.tx);
    const ended = await tripsRepo.endTrips(list.id, now, {}, scope.tx);
    annotate("shopping", { trips_ended: ended.length });
    if (ended.length > 0) scope.changed();
    const items = await shoppingRepo.findItems(list.id, scope.tx);
    return tripOutcome(scope, list, { running, ended, items, userId });
  });
  if (done) await tellDoneShopping(userId, done, send);
}

type TripOutcome = { householdId: string; listId: string; message: PushMessage };

/**
 * How the trip the caller just ended went, for the housemates who were told it started; null when
 * it isn't theirs, it didn't notify (a quiet restart told nobody), or nothing ended
 */
function tripOutcome(
  scope: HouseholdScope,
  list: shoppingRepo.ListRecord,
  trip: {
    running: tripsRepo.RunningTrip | null;
    ended: tripsRepo.EndedTrip[];
    /** The list as the trip ended */
    items: shoppingRepo.ItemRecord[];
    userId: string;
  },
): TripOutcome | null {
  const { running, ended, items, userId } = trip;
  const theirs = ended.find((t) => t.id === running?.id && t.shopperId === userId && t.notified);
  if (!running || !theirs) return null;
  // What the shopper ticked on this trip, not what a housemate ticked at home ("we have it")
  const got = items.filter(
    (item) =>
      item.checkedBy?.id === userId &&
      item.checkedAt !== null &&
      Temporal.Instant.compare(item.checkedAt, running.startedAt) >= 0,
  ).length;
  const left = items
    .filter((item) => item.checkedAt === null)
    .map((item) => item.name)
    // Oldest first, as the list was written
    .toReversed();
  const { title, body } = doneShopping(running.shopper?.name, list.name, got, left);
  return {
    householdId: scope.householdId,
    listId: list.id,
    // The same tag as "is going shopping", so this takes its place, quietly
    message: { title, body, url: `/lists/${list.id}`, tag: `shopping-trip-${list.id}` },
  };
}

async function tellDoneShopping(userId: string, done: TripOutcome, send: SendPush) {
  try {
    const told = await remindersService.tellHousemates(
      { householdId: done.householdId, exceptUserId: userId, message: done.message },
      send,
    );
    annotate("shopping", { housemates_told_done: told });
  } catch (err) {
    // The trip has ended even if a push service is down
    logger.warn(
      { component: "shopping", list_id: done.listId, error: describeError(err) },
      "Couldn't tell the household a shopping trip ended",
    );
  }
}

/**
 * Tells each shopper what housemates have added to their list since they left, in one push per
 * trip that each new telling replaces. Runs every few seconds (shopping.scheduler.ts); claiming the
 * trip first means two API instances never tell the same news twice. Returns how many trips told.
 */
export async function tellShoppersWhatsNew(
  now: Temporal.Instant,
  send: SendPush = sendPush,
): Promise<number> {
  const settledBefore = now.subtract(NEWS_SETTLES);
  const trips = await tripsRepo.findTripsWithNews(now.subtract(TRIP_LASTS), settledBefore);
  let told = 0;
  for (const trip of trips) {
    try {
      if (await tellShopper(trip, settledBefore, send)) told += 1;
    } catch (err) {
      // One trip's trouble mustn't keep the others waiting
      logger.warn(
        { component: "shopping", trip_id: trip.id, error: describeError(err) },
        "Couldn't tell a shopper what's new on their list",
      );
    }
  }
  return told;
}

async function tellShopper(
  trip: tripsRepo.TripWithNews,
  settledBefore: Temporal.Instant,
  send: SendPush,
): Promise<boolean> {
  if (!(await tripsRepo.claimTripNews(trip.id, trip.toldShopperUntil, settledBefore))) {
    return false;
  }
  // Someone who left the household mid-trip mustn't hear what's on its list
  if (!(await householdsService.isMemberOf(trip.householdId, trip.shopperId))) return false;
  const news = newOnList(trip.listName, await tripsRepo.findNewSinceTrip(trip, settledBefore));
  if (!news) return false;
  await remindersService.tellTripListeners(
    [trip.shopperId],
    // Each telling buzzes again, though it replaces the last: the phone is in a pocket
    { ...news, url: `/lists/${trip.listId}`, tag: `shopping-new-${trip.id}`, renotify: true },
    send,
  );
  return true;
}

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

/** A list with its items and the trip running for it, if any */
async function loadList(list: shoppingRepo.ListRecord, executor?: Executor): Promise<ShoppingList> {
  const items = await shoppingRepo.findItems(list.id, executor);
  const trip = await tripsRepo.findRunningTrip(
    list.id,
    Temporal.Now.instant().subtract(TRIP_LASTS),
    executor,
  );
  annotate("shopping", { item_count: items.length });
  // An aisle renamed since the order was saved drops out, and the app puts it back in its usual place
  const aisleOrder = list.aisleOrder?.filter(isAisle) ?? null;
  return { ...list, items: items.map(toItem), trip, aisleOrder };
}

const toItem = shoppingRepo.asShownItem;
