// A shopping trip on the server: one or more members out shopping for a list (docs/features.md,
// Going shopping). Each person's time on it is a stay.
//
// 1. Starting while a trip runs on the list joins it, and tells no one. Both need the app's own id,
//    which is the stay's: a retry gives back the trip as it is now, and never joins again after
//    leaving. An id that is someone else's, or from another list, is refused (tripIdTaken).
// 2. Only one trip runs per list. It runs while someone still in the household is on it.
// 3. A trip stops counting TRIP_LASTS after it started, whoever joined since. One that no longer
//    runs is closed when the next one starts.
// 4. Starting again within QUIET_AFTER_PING of a trip that notified tells nobody.
// 5. "End trip" takes the caller off, and so does clearing ticked items with things still to get.
//    Clearing with everything ticked ends the trip for everyone. It also ends when the last person
//    leaves. From someone who isn't on it, neither ends anything: a request sent twice mustn't end
//    the trip for the others. The rule is tripLeaving (trip-leaving.ts), which the web app shares.
// 6. When a trip ends (not by rule 3), and it notified when it started, everyone but the person who
//    ended it hears how it went, also those who were on it. "Got" counts what people ticked while
//    they were on the trip, cleared or not. The list is read as leave() runs, so the caller calls it
//    before clearing ticked items. The message uses the same tag as the start message, so it
//    replaces it.
// 7. What others add while someone is out reaches them as one push per trip once the adds have
//    settled for NEWS_SETTLES. It is claimed so that two instances never both send, and it is not
//    sent to someone who has left the trip or the household.
// 8. A push service being down never fails the trip (tell).
//
// Part of the shopping service: start() and leave() run in the transaction its caller passes, and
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
import { tripFull, tripIdTaken } from "./shopping.errors.ts";
import type { ShoppingTrip } from "./shopping.schema.ts";
import { tripLeaving } from "./trip-leaving.ts";
import { doneShopping, firstName, newOnList } from "./trip-news.ts";

// A trip nobody ends stops showing after this long
const TRIP_LASTS = Temporal.Duration.from({ hours: 2 });
// Starting again within this long of a trip that notified doesn't notify again
const QUIET_AFTER_PING = Temporal.Duration.from({ minutes: 30 });
// What's added while someone's out waits this long before it's told, so a burst (Send to list
// adds one item per request) arrives as one push
const NEWS_SETTLES = Temporal.Duration.from({ seconds: 15 });

// Joining again is a new stay, so a trip can only hold so many
const MAX_STAYS = 50;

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

/** The trip running for each of these lists (rules 2-3), as `viewerId` gets it, by list id */
export async function runningTrips(
  listIds: readonly string[],
  viewerId: string,
  executor?: Executor,
): Promise<Map<string, ShoppingTrip>> {
  const trips = await tripsRepo.findRunningTrips(listIds, cutOff(Temporal.Now.instant()), executor);
  return new Map([...trips].map(([listId, trip]) => [listId, tripFor(trip, viewerId)]));
}

/** The trip as the API sends it to this person: `shopper` is them when they're on it */
function tripFor({ id, startedAt, shoppers }: tripsRepo.RunningTrip, viewerId: string) {
  const shopper = shoppers.find((each) => each.id === viewerId) ?? shoppers[0];
  return {
    id,
    startedAt,
    shopper: shopper ? { id: shopper.id, name: shopper.name } : null,
    shoppers,
  };
}

/**
 * Puts the caller on the list's trip, starting one if none is running (rules 1-4). Not through
 * createOnce: a retry gives back the trip as it is now, not the stay it made.
 */
export async function start(
  scope: HouseholdScope,
  list: List,
  userId: string,
  stayId: string,
): Promise<{ trip: ShoppingTrip; news: TripNews | null }> {
  const { householdId, tx } = scope;
  const now = Temporal.Now.instant();
  const since = cutOff(now);
  await shoppingRepo.lockList({ householdId, listId: list.id }, tx);

  const sentBefore = await tripsRepo.findStayById(stayId, tx);
  if (sentBefore && (sentBefore.listId !== list.id || sentBefore.userId !== userId)) {
    throw tripIdTaken();
  }
  const running = await tripsRepo.findRunningTrip(list.id, since, tx);
  if (sentBefore) {
    annotate("shopping", { retried: true });
    const over = { id: sentBefore.tripId, startedAt: sentBefore.startedAt };
    return {
      trip: running ? tripFor(running, userId) : { ...over, shopper: null, shoppers: [] },
      news: null,
    };
  }

  if (running) {
    // Already on it, from another of their devices
    if (running.shoppers.some((shopper) => shopper.id === userId)) {
      return { trip: tripFor(running, userId), news: null };
    }
    if ((await tripsRepo.findStays(running.id, tx)).length >= MAX_STAYS) throw tripFull();
    // A stay from before they left the household and came back is over
    await tripsRepo.endStays(running.id, now, { userId }, tx);
    annotate("shopping", { joined: true });
    return { trip: await join(scope, list, userId, { stayId, tripId: running.id }), news: null };
  }

  // Close forgotten trips, so the one-running-per-list index lets a new one in
  await tripsRepo.endTrip(list.id, now, tx);
  const notify = !(await tripsRepo.wasNotifiedSince(list.id, now.subtract(QUIET_AFTER_PING), tx));
  const started = await tripsRepo.insertTrip(
    { id: stayId, householdId, listId: list.id, shopperId: userId, notified: notify },
    tx,
  );
  if (!started) throw tripIdTaken();
  const trip = await join(scope, list, userId, { stayId, tripId: stayId });
  if (!notify) return { trip, news: null };
  const message = tripMessage(list, {
    title: `${firstName(trip.shopper?.name)} is going shopping`,
    body: `Need anything? Add it to ${list.name}.`,
  });
  return { trip, news: { householdId, listId: list.id, kind: "started", message } };
}

async function join(
  scope: HouseholdScope,
  list: List,
  userId: string,
  { stayId, tripId }: { stayId: string; tripId: string },
): Promise<ShoppingTrip> {
  if (!(await tripsRepo.insertStay({ id: stayId, tripId, userId }, scope.tx))) throw tripIdTaken();
  scope.changed();
  const since = cutOff(Temporal.Now.instant());
  const trip = await tripsRepo.findRunningTrip(list.id, since, scope.tx);
  if (!trip) throw tripIdTaken();
  return tripFor(trip, userId);
}

/**
 * Takes the caller off the list's trip, ending it when they were the last or when they're clearing
 * a list with everything ticked (rules 5-6). `joinedAt` is the stay they meant to leave: a request
 * that arrives late mustn't take them off one they've joined since. Call it before clearing ticked items, so "Got" still
 * sees them; someone at home clearing leaves everyone out, and only has them counted. Returns
 * whether the caller was on the trip, and what to tell if it ended.
 */
export async function leave(
  scope: HouseholdScope,
  list: List,
  userId: string,
  { clearing, joinedAt }: { clearing: boolean; joinedAt?: string | undefined },
): Promise<{ left: boolean; news: TripNews | null }> {
  const { householdId, tx } = scope;
  await shoppingRepo.lockList({ householdId, listId: list.id }, tx);
  const now = Temporal.Now.instant();
  const running = await tripsRepo.findRunningTrip(list.id, cutOff(now), tx);
  if (!running) return { left: false, news: null };

  const items = await shoppingRepo.findItems(list.id, tx);
  const stays = await tripsRepo.findStays(running.id, tx);
  const got = gotOnTrip(items, stays, running.clearedItemIds);
  if (clearing) await tripsRepo.setClearedItems(running.id, got, tx);
  const waiting = items.filter((item) => item.checkedAt === null);
  const outcome = tripLeaving({
    stay: running.shoppers.find((shopper) => shopper.id === userId) ?? null,
    meant: joinedAt,
    others: running.shoppers.length - 1,
    clearing,
    stillToGet: waiting.length,
  });
  if (outcome === "not-on-trip") return { left: false, news: null };

  scope.changed();
  if (outcome === "left") {
    await tripsRepo.endStays(running.id, now, { userId }, tx);
    return { left: true, news: null };
  }

  await tripsRepo.endStays(running.id, now, {}, tx);
  await tripsRepo.endTrip(list.id, now, tx);
  if (!running.notified) return { left: true, news: null };
  // Someone who left and joined again is named once
  const shoppers = [...new Map(stays.map((stay) => [stay.userId, stay.name])).values()];
  // Oldest first, as the list was written
  const left = waiting.map((item) => item.name).toReversed();
  const message = tripMessage(list, doneShopping(shoppers, list.name, got.length, left));
  return { left: true, news: { householdId, listId: list.id, kind: "done", message } };
}

/**
 * What the people on a trip got, by item id: ticked by one of them while they were on it, not what
 * a housemate ticked at home ("we have it"). An item cleared earlier counts too, unless it's back on
 * the list and still to get.
 */
function gotOnTrip(
  items: readonly shoppingRepo.ItemRecord[],
  stays: readonly tripsRepo.Stay[],
  clearedItemIds: readonly string[],
): string[] {
  const waiting = new Set(items.filter((item) => item.checkedAt === null).map((item) => item.id));
  const tickedOut = items.filter(({ checkedAt, checkedBy }) =>
    stays.some(
      ({ userId, joinedAt, leftAt }) =>
        checkedAt !== null &&
        checkedBy?.id === userId &&
        Temporal.Instant.compare(checkedAt, joinedAt) >= 0 &&
        (leftAt === null || Temporal.Instant.compare(checkedAt, leftAt) <= 0),
    ),
  );
  const cleared = clearedItemIds.filter((id) => !waiting.has(id));
  return [...new Set([...cleared, ...tickedOut.map((item) => item.id)])];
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
 * Tells each person out shopping what others have added to the list since they joined, in one push
 * that each new telling replaces (rule 7). Runs every few seconds (shopping.scheduler.ts); claiming
 * it first means two API instances never tell the same news twice. Returns how many were told.
 */
export async function tellShoppersWhatsNew(
  now: Temporal.Instant,
  send: SendPush = sendPush,
): Promise<number> {
  const settledBefore = now.subtract(NEWS_SETTLES);
  const stays = await tripsRepo.findStaysWithNews(cutOff(now), settledBefore);
  let told = 0;
  await inBatches(stays, {
    read: (batch) => readNews(batch, settledBefore),
    handle: async (stay, news) => {
      if (await tellShopper(stay, news, settledBefore, send)) told += 1;
    },
    // One person's trouble mustn't keep the others waiting
    failed: (stay, err) =>
      logger.warn(
        { component: "shopping", trip_id: stay.tripId, error: describeError(err) },
        "Couldn't tell a shopper what's new on their list",
      ),
  });
  return told;
}

/** What telling these people needs, read together so more of them don't mean more queries */
async function readNews(stays: readonly tripsRepo.StayWithNews[], settledBefore: Temporal.Instant) {
  return {
    items: await tripsRepo.findNewSinceJoining(
      stays.map((stay) => stay.id),
      settledBefore,
    ),
    devices: await remindersService.findTripListeners(stays.map((stay) => stay.shopperId)),
  };
}

async function tellShopper(
  stay: tripsRepo.StayWithNews,
  { items, devices }: Awaited<ReturnType<typeof readNews>>,
  settledBefore: Temporal.Instant,
  send: SendPush,
): Promise<boolean> {
  // Claimed one by one, right before sending. Someone who left the household mid-trip mustn't hear
  // what's on its list: the claim checks they're still in it.
  if (!(await tripsRepo.claimNews(stay.id, stay.toldUntil, settledBefore))) return false;
  const news = newOnList(stay.listName, items.get(stay.id) ?? []);
  if (!news) return false;
  await remindersService.deliver(
    devices.get(stay.shopperId) ?? [],
    // Each telling buzzes again, though it replaces the last: the phone is in a pocket
    { ...news, url: `/lists/${stay.listId}`, tag: `shopping-new-${stay.tripId}`, renotify: true },
    send,
  );
  return true;
}
