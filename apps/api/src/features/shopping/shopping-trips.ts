// A shopping trip on the server: someone out shopping for a list (docs/features.md, Going shopping).
//
// 1. Starting needs the app's own id. A retry gives back the trip as it is now and tells no one.
//    An id from another household or list is refused (tripIdTaken).
// 2. Only one trip runs per list. A second shopper gets the first shopper's trip back.
// 3. A trip stops counting TRIP_LASTS after it started. A forgotten trip is closed when the next
//    one starts.
// 4. Starting again within QUIET_AFTER_PING of a trip that notified tells nobody.
// 5. "End trip" ends the list's trip whoever started it. Clearing ticked items ends only the
//    caller's own trip (ownOnly).
// 6. When the shopper ends their own trip, and it notified when it started, the housemates hear
//    how it went. "Got" counts only what the shopper ticked since the trip started, and the list
//    is read as end() runs, so the caller ends the trip before clearing ticked items. The message
//    uses the same tag as the start message, so it replaces it.
// 7. What housemates add while the shopper is out reaches the shopper as one push per trip once
//    the adds have settled for NEWS_SETTLES. It is claimed so that two instances never both send,
//    and it is not sent to a shopper who has left the household.
// 8. A push service being down never fails the trip (tell).
//
// Part of the shopping service: start() and end() run in the transaction its caller passes, and
// give back who to tell (TripNews), sent with tell() after commit. This is the only caller of
// shopping-trips.repo.ts (lint enforces it for the shopping service).
import type { Executor } from "../../db/db.ts";
import { inBatches } from "../../lib/in-batches.ts";
import { logger } from "../../lib/logger.ts";
import { sendPush, type PushMessage, type SendPush } from "../../lib/push.ts";
import { annotate, describeError } from "../../lib/wide-event.ts";
import type { HouseholdScope } from "../households/households.service.ts";
import * as remindersService from "../reminders/reminders.service.ts";
import * as tripsRepo from "./shopping-trips.repo.ts";
import * as shoppingRepo from "./shopping.repo.ts";
import { tripIdTaken } from "./shopping.errors.ts";
import type { ShoppingTrip } from "./shopping.schema.ts";
import { doneShopping, firstName, newOnList } from "./trip-news.ts";

// A trip nobody ends stops showing after this long
const TRIP_LASTS = Temporal.Duration.from({ hours: 2 });
// Starting again within this long of a trip that notified doesn't notify again
const QUIET_AFTER_PING = Temporal.Duration.from({ minutes: 30 });
// What's added while someone's out waits this long before it's told, so a burst (Send to list
// adds one item per request) arrives as one push
const NEWS_SETTLES = Temporal.Duration.from({ seconds: 15 });

/** Who to tell about a trip, after the write that started or ended it commits */
export type TripNews = {
  householdId: string;
  listId: string;
  kind: "started" | "done";
  message: PushMessage;
};

type List = Pick<shoppingRepo.ListRecord, "id" | "name">;

/** Trips that started before this have stopped counting (rule 3) */
function cutOff(now: Temporal.Instant): Temporal.Instant {
  return now.subtract(TRIP_LASTS);
}

/** The trip running for each of these lists (rule 3), by list id */
export function runningTrips(
  listIds: readonly string[],
  executor?: Executor,
): Promise<Map<string, ShoppingTrip>> {
  return tripsRepo.findRunningTrips(listIds, cutOff(Temporal.Now.instant()), executor);
}

/**
 * Starts the caller's trip on the list (rules 1-4). Returns the trip now running: if someone else
 * is already out, theirs, and no news.
 */
export async function start(
  scope: HouseholdScope,
  list: List,
  userId: string,
  tripId: string,
): Promise<{ trip: ShoppingTrip; news: TripNews | null }> {
  const { householdId, tx } = scope;
  const now = Temporal.Now.instant();
  const since = cutOff(now);

  const existing = await tripsRepo.findTripById(tripId, tx);
  if (existing) {
    if (existing.householdId !== householdId || existing.listId !== list.id) throw tripIdTaken();
    annotate("shopping", { retried: true });
    const running = await tripsRepo.findRunningTrip(list.id, since, tx);
    const { id, shopper, startedAt } = existing;
    return { trip: running ?? { id, shopper, startedAt }, news: null };
  }

  await shoppingRepo.lockList({ householdId, listId: list.id }, tx);
  // Close forgotten trips, so the one-running-per-list index lets a new one in
  await tripsRepo.endTrips(list.id, now, { startedBefore: since }, tx);
  const running = await tripsRepo.findRunningTrip(list.id, since, tx);
  if (running) return { trip: running, news: null };

  const notify = !(await tripsRepo.wasNotifiedSince(list.id, now.subtract(QUIET_AFTER_PING), tx));
  await tripsRepo.insertTrip(
    { id: tripId, householdId, listId: list.id, shopperId: userId, notified: notify },
    tx,
  );
  scope.changed();
  const trip = await tripsRepo.findRunningTrip(list.id, since, tx);
  if (!trip) throw tripIdTaken();
  if (!notify) return { trip, news: null };
  const message = tripMessage(list, {
    title: `${firstName(trip.shopper?.name)} is going shopping`,
    body: `Need anything? Add it to ${list.name}.`,
  });
  return { trip, news: { householdId, listId: list.id, kind: "started", message } };
}

/**
 * Ends the list's trip, or only the caller's (rules 5-6), reading the list as it ends first. Call
 * it before clearing ticked items, so "Got" still sees them. Returns how many trips ended, and how
 * the caller's own trip went for the housemates who were told it started.
 */
export async function end(
  scope: HouseholdScope,
  list: List,
  userId: string,
  { ownOnly }: { ownOnly: boolean },
): Promise<{ ended: number; news: TripNews | null }> {
  const { tx } = scope;
  const now = Temporal.Now.instant();
  const running = await tripsRepo.findRunningTrip(list.id, cutOff(now), tx);
  const items = await shoppingRepo.findItems(list.id, tx);
  // Someone at home clearing ticked items mustn't end the shopper's trip
  const ended = await tripsRepo.endTrips(list.id, now, ownOnly ? { shopperId: userId } : {}, tx);
  const theirs = ended.find((t) => t.id === running?.id && t.shopperId === userId && t.notified);
  if (!running || !theirs) return { ended: ended.length, news: null };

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
  const message = tripMessage(list, doneShopping(running.shopper?.name, list.name, got, left));
  return {
    ended: ended.length,
    news: { householdId: scope.householdId, listId: list.id, kind: "done", message },
  };
}

/** "Is going shopping" and "is done shopping" share a tag, so the second takes the first's place */
function tripMessage(list: List, { title, body }: { title: string; body: string }): PushMessage {
  return { title, body, url: `/lists/${list.id}`, tag: `shopping-trip-${list.id}` };
}

const TOLD = {
  started: {
    annotation: "housemates_notified",
    failed: "Couldn't tell the household about a shopping trip",
  },
  done: {
    annotation: "housemates_told_done",
    failed: "Couldn't tell the household a shopping trip ended",
  },
} as const;

/** Tells the housemates the news, after commit (rule 8). Returns how many devices got it. */
export async function tell(userId: string, news: TripNews, send: SendPush): Promise<number> {
  const { annotation, failed } = TOLD[news.kind];
  try {
    const told = await remindersService.tellHousemates(
      { householdId: news.householdId, exceptUserId: userId, message: news.message },
      send,
    );
    annotate("shopping", { [annotation]: told });
    return told;
  } catch (err) {
    // The trip has started or ended even if a push service is down
    logger.warn({ component: "shopping", list_id: news.listId, error: describeError(err) }, failed);
    return 0;
  }
}

/**
 * Tells each shopper what housemates have added to their list since they left, in one push per
 * trip that each new telling replaces (rule 7). Runs every few seconds (shopping.scheduler.ts);
 * claiming the trip first means two API instances never tell the same news twice. Returns how
 * many trips told.
 */
export async function tellShoppersWhatsNew(
  now: Temporal.Instant,
  send: SendPush = sendPush,
): Promise<number> {
  const settledBefore = now.subtract(NEWS_SETTLES);
  const trips = await tripsRepo.findTripsWithNews(cutOff(now), settledBefore);
  let told = 0;
  await inBatches(trips, {
    read: (batch) => readNews(batch, settledBefore),
    handle: async (trip, news) => {
      if (await tellShopper(trip, news, settledBefore, send)) told += 1;
    },
    // One trip's trouble mustn't keep the others waiting
    failed: (trip, err) =>
      logger.warn(
        { component: "shopping", trip_id: trip.id, error: describeError(err) },
        "Couldn't tell a shopper what's new on their list",
      ),
  });
  return told;
}

/** What telling these trips' shoppers needs, read together so more trips don't mean more queries */
async function readNews(trips: readonly tripsRepo.TripWithNews[], settledBefore: Temporal.Instant) {
  const shopperIds = trips.map((trip) => trip.shopperId);
  return {
    items: await tripsRepo.findNewSinceTrips(
      trips.map((trip) => trip.id),
      settledBefore,
    ),
    devices: await remindersService.findTripListeners(shopperIds),
  };
}

async function tellShopper(
  trip: tripsRepo.TripWithNews,
  { items, devices }: Awaited<ReturnType<typeof readNews>>,
  settledBefore: Temporal.Instant,
  send: SendPush,
): Promise<boolean> {
  // Claimed one by one, right before sending. Someone who left the household mid-trip mustn't hear
  // what's on its list: the claim checks they're still in it.
  if (!(await tripsRepo.claimTripNews(trip.id, trip.toldShopperUntil, settledBefore))) {
    return false;
  }
  const news = newOnList(trip.listName, items.get(trip.id) ?? []);
  if (!news) return false;
  await remindersService.deliver(
    devices.get(trip.shopperId) ?? [],
    // Each telling buzzes again, though it replaces the last: the phone is in a pocket
    { ...news, url: `/lists/${trip.listId}`, tag: `shopping-new-${trip.id}`, renotify: true },
    send,
  );
  return true;
}
