import type { QueryClient } from "@tanstack/react-query";

import { isUnreachable } from "../../lib/api.ts";
import { readStorage, writeStorage } from "../../lib/device-storage.ts";
import { changeFailed } from "../../lib/feedback.ts";
import { firstName, namesList, type PersonSummary } from "../../lib/shared-with.ts";
import { platform } from "../../lib/platform.ts";

import {
  endTrip,
  startTrip,
  type ShoppingItem,
  type ShoppingList,
  type ShoppingTrip,
} from "./shopping.api.ts";
import { listQuery } from "./shopping.queries.ts";

export type Shopper = ShoppingTrip["shoppers"][number];

export type SavedTrip = Omit<ShoppingTrip, "shoppers"> & { shoppers?: ShoppingTrip["shoppers"] };

export function shoppersOn(trip: SavedTrip | null | undefined): readonly Shopper[] {
  if (!trip) return [];
  if (trip.shoppers) return trip.shoppers;
  return trip.shopper ? [{ ...trip.shopper, joinedAt: trip.startedAt }] : [];
}

export type TripView = {
  trip: { id: string; startedAt: string } | null;
  me: Shopper | null;
  others: readonly Shopper[];
};

export function tripOf(list: { trip?: SavedTrip | null }, viewerId: string): TripView {
  const shoppers = shoppersOn(list.trip);
  if (!list.trip || shoppers.length === 0) return { trip: null, me: null, others: [] };
  return {
    trip: { id: list.trip.id, startedAt: list.trip.startedAt },
    me: shoppers.find((shopper) => shopper.id === viewerId) ?? null,
    others: shoppers.filter((shopper) => shopper.id !== viewerId),
  };
}

export function withoutShopper(trip: SavedTrip, shopperId: string): ShoppingTrip | null {
  const shoppers = shoppersOn(trip).filter((shopper) => shopper.id !== shopperId);
  const first = shoppers[0];
  if (!first) return null;
  return { ...trip, shopper: { id: first.id, name: first.name }, shoppers };
}

export function joinLabel(others: readonly Shopper[]): string {
  return others.length > 2 ? `Join ${others.length} people` : `Join ${firstNames(others)}`;
}

export function stillOut(others: readonly Shopper[]): string {
  return others.length === 1
    ? `${firstNames(others)}'s still out`
    : `${firstNames(others)} are still out`;
}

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

export function firstNames(shoppers: readonly Shopper[]): string {
  return namesList(shoppers.map((shopper) => firstName(shopper.name)));
}

export function whoIsOut(others: readonly Shopper[]): string {
  if (others.length > 2) return `${others.length} people out`;
  return others.length === 1 ? `${firstNames(others)}'s out` : `${firstNames(others)} are out`;
}

export function showsAddedBy({ onMyTrip, isNew }: { onMyTrip: boolean; isNew: boolean }): boolean {
  return !onMyTrip || isNew;
}

export interface TripCommands {
  start: () => Promise<boolean>;
  end: () => Promise<boolean>;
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
      return Promise.resolve()
        .then(() => startTrip(listId, platform().newId()))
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
        return true;
      } catch (err) {
        if (ending) setTrip({ ...ending, shoppers: [...shoppersOn(ending)] });
        void queryClient.invalidateQueries({ queryKey: listQuery(listId).queryKey });
        changeFailed(err, endFailure(err, shoppersOn(ending).length > 1));
        return false;
      }
    },
  };
}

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

export function closeTripNews(tripId: string): Promise<void> {
  return platform().closeNotifications(`shopping-new-${tripId}`);
}

const ASKS_AFTER_TICK = Temporal.Duration.from({ minutes: 15 });
const QUIET_AFTER_TRIP = Temporal.Duration.from({ hours: 2 });
const LAST_TRIP_KEY = "taskhold-last-trip";

export function rememberTripHere(at: Temporal.Instant): void {
  writeStorage(LAST_TRIP_KEY, at.toString());
}

export function lastTripHere(): Temporal.Instant | null {
  const saved = readStorage(LAST_TRIP_KEY);
  if (!saved) return null;
  try {
    return Temporal.Instant.from(saved);
  } catch {
    return null;
  }
}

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

function startFailure(error: unknown): string {
  return isUnreachable(error)
    ? "No connection, so nobody was told. Check your signal and try again."
    : "Couldn't start your trip, so nobody was told. Try again.";
}

function joinFailure(error: unknown): string {
  return isUnreachable(error)
    ? "No connection, so you haven't joined. Check your signal and try again."
    : "Couldn't join the trip. Try again.";
}

function endFailure(error: unknown, accompanied: boolean): string {
  if (isUnreachable(error)) {
    return "No connection, so you're still on the trip. Check your signal and try again.";
  }
  return accompanied
    ? "Couldn't take you off the trip. Try again."
    : "Couldn't end your trip. Try again.";
}
