import { tripLeaving, type TripLeaving } from "@taskhold/api/trip-leaving";

import type { ShoppingItem, ShoppingList, ShoppingTrip } from "./shopping.api.ts";
import {
  shoppersOn,
  stillOut,
  tripOf,
  withoutShopper,
  type SavedTrip,
  type Shopper,
} from "./shopping-trip.ts";

export type ClearTicked = {
  ticked: readonly ShoppingItem[];
  outcome: TripLeaving;
  others: readonly Shopper[];
  hint: string;
  finishesTrip: boolean;
  message: string;
};

export function clearTicked(list: ShoppingList, viewerId: string): ClearTicked {
  const ticked = list.items.filter((item) => item.checked);
  const { me, others } = tripOf(list, viewerId);
  const outcome = tripLeaving({
    stay: me,
    others: others.length,
    clearing: true,
    stillToGet: list.items.length - ticked.length,
  });
  return {
    ticked,
    outcome,
    others,
    hint: hintFor(outcome, others),
    finishesTrip: outcome === "finished",
    message: messageFor(outcome, ticked.length, others),
  };
}

export function tripAfterClear(
  { trip, items }: { trip?: SavedTrip | null; items: readonly Pick<ShoppingItem, "checked">[] },
  { shopperId, joinedAt }: { shopperId: string; joinedAt?: string | undefined },
): ShoppingTrip | null {
  if (!trip) return null;
  const shoppers = shoppersOn(trip);
  const outcome = tripLeaving({
    stay: shoppers.find((shopper) => shopper.id === shopperId) ?? null,
    meant: joinedAt,
    others: shoppers.length - 1,
    clearing: true,
    stillToGet: items.filter((item) => !item.checked).length,
  });
  switch (outcome) {
    case "not-on-trip":
      return { ...trip, shoppers: [...shoppers] };
    case "left":
      return withoutShopper(trip, shopperId);
    case "ended":
    case "finished":
      return null;
  }
}

function hintFor(outcome: TripLeaving, others: readonly Shopper[]): string {
  const cleared = "Clears them for everyone";
  switch (outcome) {
    case "not-on-trip":
      return cleared;
    case "left":
      return `${cleared} and takes you off the trip. ${stillOut(others)}`;
    case "ended":
      return `${cleared} and ends your trip`;
    case "finished":
      if (others.length === 0) return `${cleared} and ends your trip`;
      return `${cleared} and ends the trip for ${others.length === 1 ? "you both" : "all of you"}`;
  }
}

function messageFor(outcome: TripLeaving, count: number, others: readonly Shopper[]): string {
  const cleared = count === 1 ? "Cleared 1 ticked item" : `Cleared ${count} ticked items`;
  switch (outcome) {
    case "not-on-trip":
      return cleared;
    case "left":
      return `${cleared} · ${stillOut(others)}`;
    case "ended":
      return `${cleared} · trip ended`;
    case "finished":
      return `Done shopping · ${cleared.toLowerCase()}`;
  }
}
