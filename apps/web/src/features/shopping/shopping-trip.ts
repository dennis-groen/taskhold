// Going shopping on this device: "I'm going shopping", "I'm done", and what the cached list shows
// meanwhile. A trip needs a connection on purpose (a ping that waits offline and goes out at the
// checkout is worse than none), so these are plain calls, not offline changes.
import type { QueryClient } from "@tanstack/react-query";

import { isUnreachable } from "@/lib/api.ts";
import { readStorage, writeStorage } from "@/lib/device-storage.ts";
import { changeFailed, inform } from "@/lib/feedback.ts";
import { closeNotifications } from "@/lib/push-device.ts";
import { firstName, type PersonSummary } from "@/lib/shared-with.ts";

import {
  endTrip,
  startTrip,
  type ShoppingItem,
  type ShoppingList,
  type ShoppingTrip,
} from "./shopping.api.ts";
import { listQuery } from "./shopping.queries.ts";

/** The list's trip, and whether the viewer is the one out shopping */
export function tripOf(
  // A list saved on the device before trips existed has no trip field
  list: { trip?: ShoppingTrip | null },
  viewerId: string,
): { trip: ShoppingTrip | null; mine: boolean } {
  const trip = list.trip ?? null;
  return { trip, mine: trip?.shopper?.id === viewerId };
}

/**
 * Whether a row shows who added it. On your own trip it's on nearly every row of a two-person
 * household and says the least, so only items New since you left keep it.
 */
export function showsAddedBy({ onMyTrip, isNew }: { onMyTrip: boolean; isNew: boolean }): boolean {
  return !onMyTrip || isNew;
}

export interface TripCommands {
  /** Tells the household the viewer is going shopping. Never rejects: a failure ends in a notice. */
  start: () => Promise<void>;
  /** Ends the trip on screen straight away, rolling back with a refetch if the API refuses. Never rejects. */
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

  return {
    start: () =>
      // Started inside the chain, so anything that throws on the way still ends in the notice
      Promise.resolve()
        .then(() => startTrip(listId, crypto.randomUUID()))
        .then((started) => {
          setTrip(started);
          rememberTripHere(Temporal.Now.instant());
          if (started.shopper && started.shopper.id !== viewer.id) {
            inform(
              `${firstName(started.shopper.name)} is already out shopping`,
              "They'll tick things off as they go.",
            );
          }
        })
        .catch((err: unknown) => changeFailed(err, startFailure(err))),
    end: async () => {
      const ending = queryClient.getQueryData(listQuery(listId).queryKey)?.trip;
      setTrip(null);
      rememberTripHere(Temporal.Now.instant());
      if (ending) void closeTripNews(ending.id);
      try {
        await endTrip(listId);
      } catch (err) {
        await queryClient.invalidateQueries({ queryKey: listQuery(listId).queryKey });
        changeFailed(err, "Couldn't end your trip. Try again.");
      }
    },
  };
}

/**
 * The items other people put on the list after the shopper left that are still to get: what the
 * shopper's phone marks New, so they don't walk past it. Ticked ones are dealt with, so they drop out.
 */
export function newSinceTrip(
  items: readonly Pick<ShoppingItem, "id" | "checked" | "createdAt" | "addedBy">[],
  trip: Pick<ShoppingTrip, "startedAt">,
  viewerId: string,
): Set<string> {
  const left = Temporal.Instant.from(trip.startedAt);
  return new Set(
    items
      .filter(
        (item) =>
          !item.checked &&
          item.addedBy?.id !== viewerId &&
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

/** How long the shopper has been gone: for screen readers "left 5 min ago", on the bar "5 min" */
export function timeOut(
  trip: Pick<ShoppingTrip, "startedAt">,
  now: Temporal.Instant,
): { spoken: string; short: string } {
  const minutes = Math.floor(
    now.since(Temporal.Instant.from(trip.startedAt), { largestUnit: "minute" }).minutes,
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
