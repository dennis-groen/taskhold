// What Enter does in the Buy again filter, for what's typed (see buy-again-sheet.ts)
import type { Aisles } from "./aisles.ts";
import type { SheetView } from "./buy-again-sheet.ts";
import { filterEnterTarget, type BuyAgainCatalog } from "./buy-again.ts";
import { findOnList, itemKey, type Entry } from "./item-entry.ts";
import type { ShoppingItem, ShoppingList } from "./shopping.api.ts";

/**
 * What Enter acts on for what's typed (null while editing), the row it would change, and the card
 * that adds exactly what was typed
 */
export function enterChoices(
  catalog: BuyAgainCatalog,
  current: ShoppingList | undefined,
  typed: Entry | null,
  openByKey: ReadonlyMap<string, ShoppingItem>,
  aisles: Aisles,
): Pick<SheetView, "enter" | "enterKey" | "addTyped"> {
  if (!current || !typed?.name) return { enter: null, enterKey: null, addTyped: null };
  const target = filterEnterTarget(
    catalog.sections.flatMap((section) => section.items),
    typed.name,
  );
  const typedOnList = findOnList(current.items, typed.name);
  // Already waiting with the amount typed (or none typed), so Enter would only say so
  const waitingAsTyped = (item: ShoppingItem | undefined) =>
    item !== undefined && !item.checked && (!typed.quantity || typed.quantity === item.quantity);
  const targetKey = target.kind === "item" ? itemKey(target.item.name) : null;
  return {
    enter: target,
    // Only mark what Enter would change: a highlight would promise an action that doesn't happen
    enterKey: targetKey !== null && !waitingAsTyped(openByKey.get(targetKey)) ? targetKey : null,
    // Offer adding exactly what was typed whenever no past buy has that name
    addTyped:
      targetKey === itemKey(typed.name)
        ? null
        : {
            name: typed.name,
            quantity: typed.quantity,
            existing: typedOnList,
            enterTarget: target.kind === "add" && !waitingAsTyped(typedOnList),
            aisle: aisles.sorted ? aisles.of(typed.name) : null,
          },
  };
}
