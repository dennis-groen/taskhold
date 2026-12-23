// The order the Buy again sheet's rows keep from the moment it opens, so none jumps while tapping.
import type { BuyAgainCatalog } from "./buy-again.ts";
import { itemKey, waitingOn } from "./item-entry.ts";
import type { ShoppingItem } from "./shopping.api.ts";

export type OpeningOrder = {
  /** Running low, by item key: what's still to add leads, rows already on the list go last */
  runningLow: string[];
  /** Everything running low was waiting already */
  allOnList: boolean;
  /** What the list had waiting, which the aisles show after what can still be added */
  waiting: ReadonlySet<string>;
};

/** The past buys without those waiting on the list, for the panel right beside it */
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
