// Which aisle an item goes in, and the order a list's aisles come in. An item's name decides its
// aisle (categories.ts) unless the household moved it, which holds for that name on every list. A
// list keeps the usual supermarket order unless someone sorted it to match their shop. A plain list
// doesn't sort into aisles at all (plain-lists.ts).
import type { QueryClient } from "@tanstack/react-query";
import { isAisle } from "@taskhold/api/shopping-aisles";

import { CATEGORIES, categorize, type Category } from "./categories.ts";
import { itemKey } from "./item-entry.ts";
import { sortsIntoAisles } from "./plain-lists.ts";
import type { ShoppingList } from "./shopping.api.ts";
import { aislesQuery } from "./shopping.queries.ts";

export type Aisles = {
  /** The aisle an item with this name goes in */
  of: (name: string) => Category;
  /** Every aisle, in the order the list walks them */
  order: readonly Category[];
  /** False on a plain list: one card, A to Z, and nothing around it names an aisle */
  sorted: boolean;
};

/** By the item's name alone, in the usual order: before anything has loaded, and in tests */
export const USUAL_AISLES: Aisles = { of: categorize, order: CATEGORIES, sorted: true };

/** The household's moved items and a list's own order, put together */
export function aislesFor(
  // Plain strings: one from a newer app, or saved before an aisle was renamed, is checked here
  choices: readonly { name: string; aisle: string }[] | undefined,
  order: readonly Category[] | null | undefined,
): Aisles {
  // An aisle this version doesn't have (added or renamed since) is left to the name to decide
  const moved = new Map(
    choices?.flatMap(({ name, aisle }) => (isAisle(aisle) ? [[name, aisle] as const] : [])),
  );
  return {
    of: moved.size === 0 ? categorize : (name) => moved.get(itemKey(name)) ?? categorize(name),
    order: walkingOrder(order),
    sorted: true,
  };
}

/** A list's aisles: the household's moved items, the list's own order, and whether it sorts at all */
export function listAisles(
  moved: MovedItems,
  list: Pick<ShoppingList, "items" | "aisleOrder" | "sortByAisle" | "trip"> | undefined,
): Aisles {
  const aisles = aislesFor(moved.choices, list?.aisleOrder);
  if (!list) return aisles;
  return { ...aisles, sorted: sortsIntoAisles(list, aisles.of, { hold: settled(moved) }) };
}

/** The household's moved items as the device has them, and how fetching them stands */
export type MovedItems = {
  choices: readonly { name: string; aisle: string }[] | undefined;
  status: "pending" | "error" | "success";
  fetchStatus: "fetching" | "paused" | "idle";
};

/**
 * Whether the moved items are as known as they'll get: here, failed, or waiting for a connection.
 * A trip's shape is held from then, so a guess made a moment before they load isn't kept, and one
 * made offline without them still is.
 */
function settled({ choices, status, fetchStatus }: MovedItems): boolean {
  return choices !== undefined || status === "error" || fetchStatus === "paused";
}

/** listAisles with the household's moved items as the device has them, for code outside React */
export function cachedAisles(
  queryClient: QueryClient,
  list: Pick<ShoppingList, "items" | "aisleOrder" | "sortByAisle" | "trip"> | undefined,
): Aisles {
  const state = queryClient.getQueryState(aislesQuery().queryKey);
  return listAisles(
    {
      choices: state?.data,
      status: state?.status ?? "pending",
      fetchStatus: state?.fetchStatus ?? "idle",
    },
    list,
  );
}

/**
 * Every aisle once, in the list's order. Aisles it doesn't name (added since, or left out by an
 * older app) go back where the usual order has them: after the aisle that comes before them there.
 */
export function walkingOrder(order: readonly Category[] | null | undefined): readonly Category[] {
  const walked: Category[] = [...new Set(order?.filter((aisle) => isAisle(aisle)))];
  if (walked.length === 0) return CATEGORIES;
  CATEGORIES.forEach((aisle, index) => {
    if (walked.includes(aisle)) return;
    const before = index === 0 ? -1 : walked.indexOf(CATEGORIES[index - 1] ?? aisle);
    walked.splice(before + 1, 0, aisle);
  });
  return walked;
}

/** True when the order is the usual one, so it can be saved as no order at all */
export function isUsualOrder(order: readonly Category[]): boolean {
  return order.length === CATEGORIES.length && order.every((aisle, i) => aisle === CATEGORIES[i]);
}

/** The order with `aisle` one place earlier (-1) or later (1), or first; unchanged at either end */
export function moveAisle(
  order: readonly Category[],
  aisle: Category,
  by: -1 | 1 | "top",
): readonly Category[] {
  const from = order.indexOf(aisle);
  const to = by === "top" ? 0 : from + by;
  if (to === from) return order;
  if (from === -1 || to < 0 || to >= order.length) return order;
  const moved = [...order];
  moved.splice(from, 1);
  moved.splice(to, 0, aisle);
  return moved;
}

/** Things under the aisle their name puts them in, in walking order, leaving out empty aisles */
export function inAisles<T>(
  things: readonly T[],
  nameOf: (thing: T) => string,
  aisles: Aisles,
): { category: Category; items: T[] }[] {
  const grouped = new Map<Category, T[]>();
  for (const thing of things) {
    const aisle = aisles.of(nameOf(thing));
    grouped.set(aisle, [...(grouped.get(aisle) ?? []), thing]);
  }
  return aisles.order.flatMap((category) => {
    const items = grouped.get(category);
    return items ? [{ category, items }] : [];
  });
}
