import { useId, useState } from "react";

import { BasketIcon } from "@/components/icons.ts";
import { Sheet, SHEET_BODY, SheetContent, SheetEyebrow } from "@/components/layout/Sheet.tsx";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { cn } from "cn";

import type { ListChoice } from "@taskhold/core/features/meals/meal-send.ts";
import { SHEET_FOOT } from "./SendFooter.tsx";

export type ShopItem = {
  key: string;
  name: string;
  amount: string | null;
  meals: string;
  there: boolean;
  tickedOff: { amount: string | null } | null;
  mismatch: { listed: string | null; needed: string } | null;
};

export function ShopWeekSheet({
  open,
  visit,
  title,
  onClose,
  ...review
}: ReviewProps & {
  open: boolean;
  visit: number;
  title: string;
  onClose: () => void;
}) {
  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent>
        <SheetEyebrow icon={BasketIcon}>Lunches</SheetEyebrow>
        <div className="px-5 pt-1">
          <DrawerTitle className="font-heading text-2xl">{title}</DrawerTitle>
          <DrawerDescription className="sr-only">
            Untick what you have at home, then add the rest to a shopping list.
          </DrawerDescription>
        </div>
        <Review key={visit} {...review} />
      </SheetContent>
    </Sheet>
  );
}

type ReviewProps = {
  lists: readonly ListChoice[];
  list: ListChoice;
  onList: (list: ListChoice) => void;
  items: readonly ShopItem[];
  onSend: (keys: ReadonlySet<string>) => void;
};

function Review({ lists, list, onList, items, onSend }: ReviewProps) {
  const [picks, setPicks] = useState<ReadonlyMap<string, boolean>>(new Map());
  const isChosen = (item: ShopItem) => picks.get(item.key) ?? !item.tickedOff;
  const toAdd = items.filter((item) => !item.there);
  const there = items.filter((item) => item.there);
  const chosen = toAdd.filter(isChosen);
  const allInCart = toAdd.length > 0 && toAdd.every((item) => item.tickedOff);

  function footer(): string {
    if (chosen.length > 0) return `Add ${chosen.length} to ${list.name}`;
    if (allInCart && there.length === 0) return "Everything's in the cart";
    if (allInCart || toAdd.length === 0) return `Everything's on ${list.name}`;
    return "Tick what to add";
  }

  return (
    <>
      <div className={cn("min-h-0 flex-1 overflow-y-auto", SHEET_BODY)}>
        {lists.length > 1 && (
          <fieldset className="mb-4">
            <legend className="sr-only">Which list?</legend>
            <div className="flex flex-wrap gap-2">
              {lists.map((option) => (
                <Button
                  key={option.id}
                  variant="chip"
                  aria-pressed={option.id === list.id}
                  className="max-w-full"
                  onClick={() => onList(option)}
                >
                  <span className="truncate">{option.name}</span>
                </Button>
              ))}
            </div>
          </fieldset>
        )}
        {toAdd.length > 0 && (
          <ul aria-label="To add" className="divide-y divide-border">
            {toAdd.map((item) => (
              <AddRow
                key={item.key}
                item={item}
                checked={isChosen(item)}
                onToggle={() => setPicks(new Map(picks).set(item.key, !isChosen(item)))}
              />
            ))}
          </ul>
        )}
        {there.length > 0 && (
          <section className={cn(toAdd.length > 0 && "mt-6")}>
            <h3 className="mb-1 text-sm font-[750]">On {list.name} already</h3>
            <ul className="divide-y divide-border">
              {there.map((item) => (
                <li key={item.key} className="py-2.5">
                  <ItemWords item={item} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <div className={SHEET_FOOT}>
        <Button
          size="xl"
          className="w-full min-w-0"
          disabled={chosen.length === 0}
          onClick={() => onSend(new Set(chosen.map((item) => item.key)))}
        >
          <span className="truncate">{footer()}</span>
        </Button>
      </div>
    </>
  );
}

function AddRow({
  item,
  checked,
  onToggle,
}: {
  item: ShopItem;
  checked: boolean;
  onToggle: () => void;
}) {
  const nameId = useId();
  return (
    <li>
      <label
        htmlFor={`${nameId}-tick`}
        className="flex items-center gap-2 py-1 ticks-left:flex-row-reverse"
      >
        <span
          id={nameId}
          className={cn("block min-w-0 flex-1 py-1.5", !checked && "text-muted-foreground")}
        >
          <ItemWords item={item} goesBack={checked} />
        </span>
        <span className="grid size-11 shrink-0 place-items-center">
          <Checkbox
            id={`${nameId}-tick`}
            variant="tick"
            // https://base-ui.com/react/components/checkbox
            aria-labelledby={nameId}
            checked={checked}
            onCheckedChange={onToggle}
          />
        </span>
      </label>
    </li>
  );
}

function ItemWords({
  item: { name, amount, meals, mismatch, tickedOff },
  goesBack = false,
}: {
  item: ShopItem;
  goesBack?: boolean;
}) {
  return (
    <>
      <span className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 text-[1.0625rem] font-medium break-words">{name}</span>
        {amount && !mismatch && !tickedOff && (
          <span className="max-w-[60%] shrink-0 text-right text-[0.9375rem] font-semibold break-words text-muted-foreground tabular-nums">
            {amount}
          </span>
        )}
      </span>
      <span className="block text-[0.8125rem] break-words text-muted-foreground">{meals}</span>
      {tickedOff && (
        <span className="block text-[0.8125rem] text-muted-foreground">
          In the cart
          {goesBack && `, goes back on${tickedOff.amount ? ` with ${tickedOff.amount}` : ""}`}
        </span>
      )}
      {mismatch && (
        <span className="block text-[0.8125rem] font-[650]">
          {mismatch.listed ?? "No amount"} on the list, {mismatch.needed} needed
        </span>
      )}
    </>
  );
}
