import type { Executor, Transaction } from "../../db/db.ts";
import { buildPurchasePairs } from "./purchase-pairs.ts";
import * as shoppingRepo from "./shopping.repo.ts";
import type { BoughtItem } from "./shopping.schema.ts";

const BOUGHT_DAYS = 365;
const BOUGHT_LIMIT = 300;

function offeredSince(): Temporal.Instant {
  return Temporal.Now.instant().subtract({ hours: 24 * BOUGHT_DAYS });
}

function boughtKey(name: string): string {
  return name.toLowerCase();
}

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
    await shoppingRepo.deletePurchasesBefore(householdId, offeredSince(), tx);
  } else if (ticked === false) {
    await shoppingRepo.forgetPurchase(ref, tx);
  } else {
    await shoppingRepo.updatePurchase(ref, { name, quantity }, tx);
  }
}

export async function boughtItems(householdId: string, executor: Executor): Promise<BoughtItem[]> {
  const since = offeredSince();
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

export function forgetBought(
  tx: Transaction,
  householdId: string,
  names: readonly string[],
): Promise<number> {
  return shoppingRepo.forgetPurchasesByName(householdId, names, tx);
}
