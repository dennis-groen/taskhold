import type { QueryClient } from "@tanstack/react-query";
import { isAisle } from "@taskhold/api/shopping-aisles";

import { CATEGORIES, categorize, type Category } from "./categories.ts";
import { itemKey } from "./item-entry.ts";
import { sortsIntoAisles } from "./plain-lists.ts";
import type { ShoppingList } from "./shopping.api.ts";
import { aislesQuery } from "./shopping.queries.ts";

export type Aisles = {
  of: (name: string) => Category;
  order: readonly Category[];
  sorted: boolean;
};

export const USUAL_AISLES: Aisles = { of: categorize, order: CATEGORIES, sorted: true };

export function aislesFor(
  choices: readonly { name: string; aisle: string }[] | undefined,
  order: readonly Category[] | null | undefined,
): Aisles {
  const moved = new Map(
    choices?.flatMap(({ name, aisle }) => (isAisle(aisle) ? [[name, aisle] as const] : [])),
  );
  return {
    of: moved.size === 0 ? categorize : (name) => moved.get(itemKey(name)) ?? categorize(name),
    order: walkingOrder(order),
    sorted: true,
  };
}

export function listAisles(
  moved: MovedItems,
  list: Pick<ShoppingList, "items" | "aisleOrder" | "sortByAisle" | "trip"> | undefined,
): Aisles {
  const aisles = aislesFor(moved.choices, list?.aisleOrder);
  if (!list) return aisles;
  return { ...aisles, sorted: sortsIntoAisles(list, aisles.of, { hold: settled(moved) }) };
}

export type MovedItems = {
  choices: readonly { name: string; aisle: string }[] | undefined;
  status: "pending" | "error" | "success";
  fetchStatus: "fetching" | "paused" | "idle";
};

function settled({ choices, status, fetchStatus }: MovedItems): boolean {
  return choices !== undefined || status === "error" || fetchStatus === "paused";
}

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

export function isUsualOrder(order: readonly Category[]): boolean {
  return order.length === CATEGORIES.length && order.every((aisle, i) => aisle === CATEGORIES[i]);
}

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
