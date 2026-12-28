// Going shopping on this device: starting or joining a trip, leaving it, and what the cached list
// shows meanwhile. A trip needs a connection on purpose (a ping that waits offline and goes out at the
// checkout is worse than none), so these are plain calls, not offline changes.
import type { QueryClient } from "@tanstack/react-query";

import { isUnreachable } from "@/lib/api.ts";
import { readStorage, writeStorage } from "@/lib/device-storage.ts";
import { changeFailed } from "@/lib/feedback.ts";
import { closeNotifications } from "@/lib/push-device.ts";
import { firstName, namesList, type PersonSummary } from "@/lib/shared-with.ts";

import {
  endTrip,
  startTrip,
  type ShoppingItem,
  type ShoppingList,
  type ShoppingTrip,
} from "./shopping.api.ts";
import { listQuery } from "./shopping.queries.ts";

/** Someone out on a trip */
export type Shopper = ShoppingTrip["shoppers"][number];

/** A trip as the cache may hold it: saved by an app from before several people could be on one */
type SavedTrip = Omit<ShoppingTrip, "shoppers"> & { shoppers?: ShoppingTrip["shoppers"] };

/** Who's out on the trip, first to join first */
export function shoppersOn(trip: SavedTrip | null | undefined): readonly Shopper[] {
  if (!trip) return [];
  if (trip.shoppers) return trip.shoppers;
  return trip.shopper ? [{ ...trip.shopper, joinedAt: trip.startedAt }] : [];
}

export type TripView = {
  /** When the trip started, and its id; null when nobody is out */
  trip: { id: string; startedAt: string } | null;
  /** The viewer's own place on it, if they're out */
  me: Shopper | null;
  /** Everyone else who's out */
  others: readonly Shopper[];
};

/** The list's trip as the viewer sees it */
export function tripOf(
  // A list saved on the device before trips existed has no trip field
  list: { trip?: SavedTrip | null },
  viewerId: string,
): TripView {
  const shoppers = shoppersOn(list.trip);
  if (!list.trip || shoppers.length === 0) return { trip: null, me: null, others: [] };
  return {
    trip: { id: list.trip.id, startedAt: list.trip.startedAt },
    me: shoppers.find((shopper) => shopper.id === viewerId) ?? null,
    others: shoppers.filter((shopper) => shopper.id !== viewerId),
  };
}

/** The trip once this person has left it: null when they were the last */
export function withoutShopper(trip: SavedTrip, shopperId: string): ShoppingTrip | null {
  const shoppers = shoppersOn(trip).filter((shopper) => shopper.id !== shopperId);
  const first = shoppers[0];
  if (!first) return null;
  return { ...trip, shopper: { id: first.id, name: first.name }, shoppers };
}

/** The list's trip once this person clears what's ticked: over when that's everything */
export function tripAfterClear(
  { trip, items }: { trip?: SavedTrip | null; items: readonly Pick<ShoppingItem, "checked">[] },
  shopperId: string,
): ShoppingTrip | null {
  if (!trip) return null;
  const onIt = shoppersOn(trip).some((shopper) => shopper.id === shopperId);
  if (onIt && items.every((item) => item.checked)) return null;
  return withoutShopper(trip, shopperId);
}

/** "Join Noor", "Join Noor and Sam", "Join 3 people" */
export function joinLabel(others: readonly Shopper[]): string {
  return others.length > 2 ? `Join ${others.length} people` : `Join ${firstNames(others)}`;
}

/** What clearing the ticked items does besides, said under the button (the API decides it) */
export function clearHint({
  shopping,
  allTicked,
  others,
}: {
  shopping: boolean;
  allTicked: boolean;
  others: readonly Shopper[];
}): string {
  const cleared = "Clears them for everyone";
  if (!shopping) return cleared;
  if (others.length === 0) return `${cleared} and ends your trip`;
  if (allTicked) {
    return `${cleared} and ends the trip for ${others.length === 1 ? "you both" : "all of you"}`;
  }
  return `${cleared} and takes you off the trip. ${stillOut(others)}`;
}

/** "Noor's still out", "Noor and Sam are still out" */
export function stillOut(others: readonly Shopper[]): string {
  return others.length === 1
    ? `${firstNames(others)}'s still out`
    : `${firstNames(others)} are still out`;
}

/** Who's out for the list, for the overview: "You're out shopping with Noor". Null when nobody is. */
export function shoppingWith(list: { trip?: SavedTrip | null }, viewerId: string): string | null {
  const { trip, me, others } = tripOf(list, viewerId);
  if (!trip) return null;
  if (me) {
    return others.length === 0
      ? "You're out shopping"
      : `You're out shopping with ${firstNames(others)}`;
  }
  return `${firstNames(others)} ${others.length === 1 ? "is" : "are"} out shopping`;
}

/** "Noor", "Noor and Sam" */
export function firstNames(shoppers: readonly Shopper[]): string {
  return namesList(shoppers.map((shopper) => firstName(shopper.name)));
}

/** Who's out, for the list's bar, which has room for two names: "Noor's out", "3 people out" */
export function whoIsOut(others: readonly Shopper[]): string {
  if (others.length > 2) return `${others.length} people out`;
  return others.length === 1 ? `${firstNames(others)}'s out` : `${firstNames(others)} are out`;
}

/**
 * Whether a row shows who added it. On your own trip it's on nearly every row of a two-person
 * household and says the least, so only items New since you left keep it.
 */
export function showsAddedBy({ onMyTrip, isNew }: { onMyTrip: boolean; isNew: boolean }): boolean {
  return !onMyTrip || isNew;
}

export interface TripCommands {
  /**
   * Puts the viewer on the list's trip: starts one, telling the household, or joins the one that's
   * running. Never rejects: a failure ends in a notice, and in false.
   */
  start: () => Promise<boolean>;
  /**
   * Takes the viewer off the trip on screen straight away, and puts them back if that fails. Never
   * rejects.
   */
  end: () => Promise<void>;
}

export function tripCommands(
  queryClient: QueryClient,
  listId: string,
  viewer: PersonSummary,
): TripCommands {
  function setTrip(next: ShoppingTrip | null) {
    queryClient.setQueryData(listQuery(listId).queryKey, (current: ShoppingList | undefined) =>
      current ? { ...current, trip: next } : current,
    );
  }

  const cachedTrip = () => queryClient.getQueryData(listQuery(listId).queryKey)?.trip;

  return {
    start: () => {
      const joining = shoppersOn(cachedTrip()).length > 0;
      // Started inside the chain, so anything that throws on the way still ends in the notice
      return Promise.resolve()
        .then(() => startTrip(listId, crypto.randomUUID()))
        .then((started) => {
          setTrip(started);
          rememberTripHere(Temporal.Now.instant());
          return true;
        })
        .catch((err: unknown) => {
          changeFailed(err, joining ? joinFailure(err) : startFailure(err));
          return false;
        });
    },
    end: async () => {
      const ending = cachedTrip();
      setTrip(ending ? withoutShopper(ending, viewer.id) : null);
      rememberTripHere(Temporal.Now.instant());
      if (ending) void closeTripNews(ending.id);
      try {
        await endTrip(listId);
      } catch (err) {
        // Without a connection a refetch wouldn't put them back, and the notice says they're still on it
        if (isUnreachable(err) && ending) setTrip({ ...ending, shoppers: [...shoppersOn(ending)] });
        const refetched = queryClient.invalidateQueries({ queryKey: listQuery(listId).queryKey });
        if (!isUnreachable(err)) await refetched;
        const accompanied = ending ? shoppersOn(ending).length > 1 : false;
        changeFailed(err, endFailure(err, accompanied));
      }
    },
  };
}

/**
 * The items other people put on the list after the shopper went out that are still to get: what the
 * shopper's phone marks New, so they don't walk past it. Ticked ones are dealt with, so they drop out.
 */
export function newSinceTrip(
  items: readonly Pick<ShoppingItem, "id" | "checked" | "createdAt" | "addedBy">[],
  me: Shopper,
): Set<string> {
  const left = Temporal.Instant.from(me.joinedAt);
  return new Set(
    items
      .filter(
        (item) =>
          !item.checked &&
          item.addedBy?.id !== me.id &&
          Temporal.Instant.compare(Temporal.Instant.from(item.createdAt), left) > 0,
      )
      .map((item) => item.id),
  );
}

/**
 * Takes the shopper's "New on …" notification for the trip off this phone: the trip is over, or
 * the list is open and marks what's new itself
 */
export function closeTripNews(tripId: string): Promise<void> {
  // The API tags it so (shopping.service.ts, tellShopper)
  return closeNotifications(`shopping-new-${tripId}`);
}

/** How long after the viewer ticks something the trip bar asks whether they're out shopping */
const ASKS_AFTER_TICK = Temporal.Duration.from({ minutes: 15 });
/** How long after a trip on this device it doesn't ask, so ticking leftovers after End trip is quiet */
const QUIET_AFTER_TRIP = Temporal.Duration.from({ hours: 2 });
/** When this device last started or ended a trip, on any list */
const LAST_TRIP_KEY = "taskhold-last-trip";

/** Keeps when this device last started or ended a trip, for asksToTell */
export function rememberTripHere(at: Temporal.Instant): void {
  writeStorage(LAST_TRIP_KEY, at.toString());
}

/** When this device last started or ended a trip, or null if never (or storage is blocked) */
export function lastTripHere(): Temporal.Instant | null {
  const saved = readStorage(LAST_TRIP_KEY);
  if (!saved) return null;
  try {
    return Temporal.Instant.from(saved);
  } catch {
    return null;
  }
}

/**
 * Whether "I'm going shopping" asks "Out shopping? Tell the house" instead: nobody's out, the
 * viewer ticked something in the last 15 minutes (people remember the button once they're in the
 * shop), there's someone to tell and a connection to tell them with, and this device hasn't had a
 * trip in the last two hours.
 */
export function asksToTell({
  items,
  viewerId,
  now,
  online,
  hasHousemates,
  lastTrip,
}: {
  items: readonly Pick<ShoppingItem, "checkedAt" | "checkedBy">[];
  viewerId: string;
  now: Temporal.Instant;
  online: boolean;
  hasHousemates: boolean;
  lastTrip: Temporal.Instant | null;
}): boolean {
  if (!online || !hasHousemates) return false;
  if (lastTrip && Temporal.Instant.compare(lastTrip, now.subtract(QUIET_AFTER_TRIP)) > 0) {
    return false;
  }
  const since = now.subtract(ASKS_AFTER_TICK);
  return items.some(
    (item) =>
      item.checkedBy?.id === viewerId &&
      item.checkedAt !== null &&
      Temporal.Instant.compare(Temporal.Instant.from(item.checkedAt), since) > 0,
  );
}

/** How long they've been gone: for screen readers "left 5 min ago", on the bar "5 min" */
export function timeOut(
  { joinedAt }: Pick<Shopper, "joinedAt">,
  now: Temporal.Instant,
): { spoken: string; short: string } {
  const minutes = Math.floor(
    now.since(Temporal.Instant.from(joinedAt), { largestUnit: "minute" }).minutes,
  );
  return minutes < 1
    ? { spoken: "left just now", short: "just left" }
    : { spoken: `left ${minutes} min ago`, short: `${minutes} min` };
}

/**
 * What to say when "I'm going shopping" fails. The app can think it's online with no signal in a
 * shop, so a request that never got through says so, rather than sounding like the push failed.
 */
function startFailure(error: unknown): string {
  return isUnreachable(error)
    ? "No connection, so nobody was told. Check your signal and try again."
    : "Couldn't start your trip, so nobody was told. Try again.";
}

/** The same for joining, which tells nobody anyway */
function joinFailure(error: unknown): string {
  return isUnreachable(error)
    ? "No connection, so you haven't joined. Check your signal and try again."
    : "Couldn't join the trip. Try again.";
}

/** In the words of the button tapped: "Leave trip" with others out, else "End trip" */
function endFailure(error: unknown, accompanied: boolean): string {
  if (isUnreachable(error)) {
    return "No connection, so you're still on the trip. Check your signal and try again.";
  }
  return accompanied
    ? "Couldn't take you off the trip. Try again."
    : "Couldn't end your trip. Try again.";
}
