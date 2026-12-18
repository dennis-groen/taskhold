// Buy again on the server: what the household has bought before. A ticked item is one purchase.
//
// 1. Ticking an item records a purchase at the time it was ticked. Ticking it again keeps the
//    first time but follows the item's current name, quantity and list.
// 2. Unticking takes the purchase back.
// 3. Editing a ticked item carries the fix into its purchase, so a typo doesn't stay in Buy again.
// 4. Deleting an item, clearing the cart or deleting the list keeps what was bought (the list id
//    goes null). So deleteItem, clearCheckedItems and deleteList don't call in here.
// 5. Item ids are chosen by the app, so a purchase from another household with the same id is
//    never touched.
// 6. Purchases are one entry per name, ignoring case (boughtKey), spelled as last bought, with
//    their usual quantity, the lists they were bought on and a trip count, over the last
//    BOUGHT_DAYS, at most BOUGHT_LIMIT entries.
// 7. "Often bought together" pairs are worked out over the same names and window.
// 8. Forgetting removes every purchase of the named items, ignoring case.
//
// Part of the shopping service: it runs on the executor or transaction its caller passes, and the
// service's scope.changed() announces what it writes.
import type { Executor, Transaction } from "../../db/db.ts";
import { buildPurchasePairs } from "./purchase-pairs.ts";
import * as shoppingRepo from "./shopping.repo.ts";
import type { BoughtItem } from "./shopping.schema.ts";

/** How far back Buy again looks, and how many names it sends at most */
const BOUGHT_DAYS = 365;
const BOUGHT_LIMIT = 300;

/**
 * The name Buy again groups purchases by: the name ignoring case. It must match the repo's
 * `lower(name)` in findPurchaseHistory, findPurchaseTripDays and forgetPurchasesByName. The web
 * app's itemKey also folds accents and plurals; the two disagree on purpose until both move
 * together, since changing it here changes which purchases group and which a Forget removes.
 */
function boughtKey(name: string): string {
  return name.toLowerCase();
}

/**
 * What a write to one item does to its purchase (rules 1-3, 5). Runs on the caller's transaction.
 * `ticked` is what this write did to the tick: true ticked it, false unticked it, undefined left it.
 */
export async function followItem(
  tx: Transaction,
  householdId: string,
  item: {
    id: string;
    listId: string;
    name: string;
    quantity: string | null;
    checkedAt: Temporal.Instant | null;
  },
  ticked: boolean | undefined,
): Promise<void> {
  const ref = { householdId, itemId: item.id };
  const { name, quantity } = item;
  if (ticked === true) {
    const boughtAt = item.checkedAt ?? Temporal.Now.instant();
    await shoppingRepo.recordPurchase(
      { ...ref, listId: item.listId },
      { name, quantity, boughtAt },
      tx,
    );
  } else if (ticked === false) {
    await shoppingRepo.forgetPurchase(ref, tx);
  } else {
    // An edit that leaves the tick changes the name or quantity (updateItemBody needs one field).
    // Only updates a purchase that exists: an item ticked before purchases were kept gets none.
    await shoppingRepo.updatePurchase(ref, { name, quantity }, tx);
  }
}

/**
 * The household's Buy again entries, with pairs (rules 6-7). The app ranks them itself, so
 * suggestions follow what's on the list and what's typed, offline too.
 */
export async function boughtItems(householdId: string, executor?: Executor): Promise<BoughtItem[]> {
  const since = Temporal.Now.instant().subtract({ hours: 24 * BOUGHT_DAYS });
  const rows = await shoppingRepo.findPurchaseHistory(
    householdId,
    { since, limit: BOUGHT_LIMIT },
    executor,
  );
  const pairs =
    rows.length >= 2
      ? buildPurchasePairs(
          await shoppingRepo.findPurchaseTripDays(householdId, { since }, executor),
          new Map(rows.map((row) => [boughtKey(row.name), row.name])),
        )
      : new Map<string, string[]>();
  return rows.map((row) => ({ ...row, pairedWith: pairs.get(boughtKey(row.name)) ?? [] }));
}

/** Forgets every purchase of `names`, ignoring case (rule 8). Returns how many rows went. */
export function forgetBought(
  tx: Transaction,
  householdId: string,
  names: readonly string[],
): Promise<number> {
  return shoppingRepo.forgetPurchasesByName(householdId, names, tx);
}
