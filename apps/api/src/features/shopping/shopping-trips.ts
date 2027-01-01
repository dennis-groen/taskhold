import { noTransaction, type Executor } from "../../db/db.ts";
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

const TRIP_LASTS = Temporal.Duration.from({ hours: 2 });
const QUIET_AFTER_PING = Temporal.Duration.from({ minutes: 30 });
const KEPT_FOR = Temporal.Duration.from({ hours: 24 * 30 });
const NEWS_SETTLES = Temporal.Duration.from({ seconds: 15 });

const MAX_STAYS = 50;

export type TripNews = {
  householdId: string;
  listId: string;
  kind: "started" | "done";
  message: PushMessage;
};

type List = Pick<shoppingRepo.ListRecord, "id" | "name">;

function cutOff(now: Temporal.Instant): Temporal.Instant {
  return now.subtract(TRIP_LASTS);
}

export async function runningTrips(
  listIds: readonly string[],
  viewerId: string,
  executor: Executor,
): Promise<Map<string, ShoppingTrip>> {
  const trips = await tripsRepo.findRunningTrips(listIds, cutOff(Temporal.Now.instant()), executor);
  return new Map([...trips].map(([listId, trip]) => [listId, tripFor(trip, viewerId)]));
}

function tripFor({ id, startedAt, shoppers }: tripsRepo.RunningTrip, viewerId: string) {
  const shopper = shoppers.find((each) => each.id === viewerId) ?? shoppers[0];
  return {
    id,
    startedAt,
    shopper: shopper ? { id: shopper.id, name: shopper.name } : null,
    shoppers,
  };
}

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
    if (running.shoppers.some((shopper) => shopper.id === userId)) {
      return { trip: tripFor(running, userId), news: null };
    }
    if ((await tripsRepo.findStays(running.id, tx)).length >= MAX_STAYS) throw tripFull();
    await tripsRepo.endStays(running.id, now, { userId }, tx);
    annotate("shopping", { joined: true });
    return { trip: await join(scope, list, userId, { stayId, tripId: running.id }), news: null };
  }

  await tripsRepo.endTrip(list.id, now, tx);
  await tripsRepo.deleteTripsBefore(list.id, now.subtract(KEPT_FOR), tx);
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
  const shoppers = [...new Map(stays.map((stay) => [stay.userId, stay.name])).values()];
  const left = waiting.map((item) => item.name).toReversed();
  const message = tripMessage(list, doneShopping(shoppers, list.name, got.length, left));
  return { left: true, news: { householdId, listId: list.id, kind: "done", message } };
}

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
    logger.warn({ component: "shopping", list_id: news.listId, error: describeError(err) }, failed);
    return 0;
  }
}

export async function tellShoppersWhatsNew(
  now: Temporal.Instant,
  { send = sendPush, signal }: { send?: SendPush; signal?: AbortSignal } = {},
): Promise<number> {
  const settledBefore = now.subtract(NEWS_SETTLES);
  const stays = await tripsRepo.findStaysWithNews(cutOff(now), settledBefore, noTransaction);
  let told = 0;
  await inBatches(
    stays,
    {
      read: (batch) => readNews(batch, settledBefore),
      handle: async (stay, news) => {
        if (await tellShopper(stay, news, settledBefore, send)) told += 1;
      },
      failed: (stay, err) =>
        logger.warn(
          { component: "shopping", trip_id: stay.tripId, error: describeError(err) },
          "Couldn't tell a shopper what's new on their list",
        ),
    },
    { signal },
  );
  return told;
}

async function readNews(stays: readonly tripsRepo.StayWithNews[], settledBefore: Temporal.Instant) {
  return {
    items: await tripsRepo.findNewSinceJoining(
      stays.map((stay) => stay.id),
      settledBefore,
      noTransaction,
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
  if (!(await tripsRepo.claimNews(stay.id, stay.toldUntil, settledBefore, noTransaction)))
    return false;
  const news = newOnList(stay.listName, items.get(stay.id) ?? []);
  if (!news) return false;
  await remindersService.deliver(
    devices.get(stay.shopperId) ?? [],
    { ...news, url: `/lists/${stay.listId}`, tag: `shopping-new-${stay.tripId}`, renotify: true },
    send,
  );
  return true;
}
