import type { Aisles } from "./aisles.ts";
import type { SheetView } from "./buy-again-sheet.ts";
import { filterEnterTarget, type BuyAgainCatalog } from "./buy-again.ts";
import { findOnList, itemKey, type Entry } from "./item-entry.ts";
import type { ShoppingItem, ShoppingList } from "./shopping.api.ts";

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
  const waitingAsTyped = (item: ShoppingItem | undefined) =>
    item !== undefined && !item.checked && (!typed.quantity || typed.quantity === item.quantity);
  const targetKey = target.kind === "item" ? itemKey(target.item.name) : null;
  return {
    enter: target,
    enterKey: targetKey !== null && !waitingAsTyped(openByKey.get(targetKey)) ? targetKey : null,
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
