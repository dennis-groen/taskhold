import { CheckIcon, PlusIcon } from "@/components/icons.ts";
import { cn } from "cn";

import type { Category } from "../categories.ts";
import type { ShoppingItem } from "../shopping.api.ts";
import { EnterKeyHint } from "./BuyAgainCatalogRow.tsx";

/**
 * "Add what I typed" as a card: for something never bought before, or when no past buy has that
 * exact name. Says what tapping it will do when the name is already on the list.
 */
export function BuyAgainQuickAddCard({
  name,
  quantity,
  existing,
  aisle,
  listName,
  enterTarget,
  onAdd,
}: {
  name: string;
  quantity: string | null;
  existing: ShoppingItem | undefined;
  /** The aisle it would go in; null on a plain list */
  aisle: Category | null;
  listName: string;
  /** Enter in the filter would do this */
  enterTarget: boolean;
  onAdd: () => void;
}) {
  const { title, sub } = quickAddWords(name, quantity, existing, listName, aisle);
  return (
    <div
      className={cn(
        "overflow-clip rounded-[20px] bg-card shadow-card transition-[background-color,box-shadow] duration-150",
        enterTarget && "bg-area-tint ring-1 ring-area/45 ring-inset",
      )}
    >
      <button
        type="button"
        onClick={onAdd}
        className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left outline-none transition-colors duration-150 hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-inset active:bg-muted/70"
      >
        <span
          aria-hidden
          className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"
        >
          {existing?.checked === false ? (
            <CheckIcon weight="bold" className="size-4" />
          ) : (
            <PlusIcon weight="bold" className="size-4" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 block text-[1.0625rem] font-medium break-words text-foreground">
            {title}
          </span>
          {sub && <span className="block truncate text-xs text-muted-foreground">{sub}</span>}
        </span>
        {enterTarget && <EnterKeyHint />}
      </button>
    </div>
  );
}

/** What tapping the card does, and the line under it: add, untick, change the amount, or nothing */
function quickAddWords(
  name: string,
  quantity: string | null,
  existing: ShoppingItem | undefined,
  listName: string,
  aisle: string | null,
): { title: string; sub: string | null } {
  if (!existing) {
    // A plain list names no aisle, and the title says it all
    return { title: `Add ${quantity ? `${quantity} ` : ""}"${name}" to ${listName}`, sub: aisle };
  }
  if (existing.checked) {
    return { title: `Untick "${existing.name}"`, sub: "Ticked · tap to get again" };
  }
  return {
    title:
      quantity && quantity !== existing.quantity
        ? `Update "${existing.name}" to ${quantity}`
        : `"${existing.name}" is already on ${listName}`,
    sub: existing.quantity ? `Waiting, ${existing.quantity}` : "Already waiting on this list",
  };
}
