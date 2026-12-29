// What clearing a list's ticked items does, as this phone says and shows it: the hint under the
// button, whether the button is Done shopping, the toast, and the list's trip afterwards. Which of
// the four outcomes it is comes from the API's own rule (tripLeaving, @taskhold/api/trip-leaving),
// so the phone's guess is what the API will do.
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
  /** Under the button: "Clears them for everyone and takes you off the trip. Noor's still out" */
  hint: string;
  /** The button is the step that finishes the trip ("Done shopping") */
  finishesTrip: boolean;
  /** The toast: "Done shopping · cleared 8 ticked items", "Cleared 3 ticked items · trip ended" */
  message: string;
};

/** What clearing the list's ticked items would do now, for this viewer */
export function clearTicked(list: ShoppingList, viewerId: string): ClearTicked {
  const ticked = list.items.filter((item) => item.checked);
  const { me, others } = tripOf(list, viewerId);
  // The viewer's clear carries their own stay, so it's always the one they're on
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

/** The list's trip after `shopperId` clears, for the stay `joinedAt` meant (by tripLeaving) */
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

/** What clearing does besides, said under the button before it's tapped */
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

/** "Cleared 2 ticked items", and on the viewer's trip "Done shopping", or what became of it */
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
