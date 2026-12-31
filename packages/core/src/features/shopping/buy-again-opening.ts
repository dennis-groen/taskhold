import type { BuyAgainCatalog } from "./buy-again.ts";
import { itemKey, waitingOn } from "./item-entry.ts";
import type { ShoppingItem } from "./shopping.api.ts";

export type OpeningOrder = {
  runningLow: string[];
  allOnList: boolean;
  waiting: ReadonlySet<string>;
};

export function withoutWaiting(
  catalog: BuyAgainCatalog,
  waiting: ReadonlySet<string>,
): BuyAgainCatalog {
  const toAdd = ({ name }: { name: string }) => !waiting.has(itemKey(name));
  const runningLow = catalog.runningLow.filter(toAdd);
  const sections = catalog.sections
    .map((section) => ({ ...section, items: section.items.filter(toAdd) }))
    .filter(({ items }) => items.length > 0);
  const total = sections.reduce((sum, { items }) => sum + items.length, runningLow.length);
  return { ...catalog, runningLow, sections, total };
}

export function openingOrder(
  { runningLow }: Pick<BuyAgainCatalog, "runningLow">,
  items: readonly ShoppingItem[],
): OpeningOrder {
  return {
    runningLow: [
      ...runningLow.filter((item) => !item.onList),
      ...runningLow.filter((item) => item.onList),
    ].map((item) => itemKey(item.name)),
    allOnList: runningLow.length > 0 && runningLow.every((item) => item.onList),
    waiting: new Set(waitingOn(items).openByKey.keys()),
  };
}
