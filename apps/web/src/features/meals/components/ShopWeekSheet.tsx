import { useId, useState } from "react";

import { BasketIcon } from "@/components/icons.ts";
import { SHEET_BODY, SheetContent, SheetEyebrow } from "@/components/layout/Sheet.tsx";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Drawer, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { cn } from "cn";

import { SHEET_FOOT, type ShoppingList } from "./SendFooter.tsx";

/** One thing the lunches ask for, as the review shows it */
export type ShopItem = {
  key: string;
  name: string;
  /** All of it the lunches need, or null when none says how much */
  amount: string | null;
  /** The lunches that ask for it: "Lasagne, Pumpkin soup" */
  meals: string;
  /** It's waiting on the list already, so there's nothing to add */
  there: boolean;
  /** Ticked off on the list: adding it puts it back to buy, with the amount it has there */
  tickedOff: { amount: string | null } | null;
  /** When the list says, or will say, too little, or an amount that can't be compared */
  mismatch: { listed: string | null; needed: string } | null;
};

/**
 * What a week's lunches need, before it goes on a list: which list, each thing once with a tick to
 * leave it out, and apart from those, what the list has already.
 */
export function ShopWeekSheet({
  open,
  visit,
  title,
  onClose,
  ...review
}: ReviewProps & {
  open: boolean;
  /** Changes each time it opens, so it opens with everything ticked */
  visit: number;
  title: string;
  onClose: () => void;
}) {
  return (
    <Drawer open={open} onOpenChange={(next) => !next && onClose()}>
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
    </Drawer>
  );
}

type ReviewProps = {
  lists: readonly ShoppingList[];
  list: ShoppingList;
  onList: (list: ShoppingList) => void;
  items: readonly ShopItem[];
  /** With the keys of what to add */
  onSend: (keys: ReadonlySet<string>) => void;
};

function Review({ lists, list, onList, items, onSend }: ReviewProps) {
  const [leftOut, setLeftOut] = useState<ReadonlySet<string>>(new Set());
  const toAdd = items.filter((item) => !item.there);
  const there = items.filter((item) => item.there);
  const chosen = toAdd.filter((item) => !leftOut.has(item.key));

  function toggle(key: string) {
    const next = new Set(leftOut);
    if (!next.delete(key)) next.add(key);
    setLeftOut(next);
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
                checked={!leftOut.has(item.key)}
                onToggle={() => toggle(item.key)}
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
          <span className="truncate">
            {toAdd.length === 0
              ? `Everything's on ${list.name}`
              : `Add ${chosen.length} to ${list.name}`}
          </span>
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
      {/* The whole row takes the tap */}
      <label
        htmlFor={`${nameId}-tick`}
        className="flex items-center gap-2 py-1 ticks-left:flex-row-reverse"
      >
        <span
          id={nameId}
          className={cn("block min-w-0 flex-1 py-1.5", !checked && "text-muted-foreground")}
        >
          <ItemWords item={item} />
        </span>
        <span className="grid size-11 shrink-0 place-items-center">
          <Checkbox
            id={`${nameId}-tick`}
            variant="tick"
            // Base UI's checkbox is a span, which the label around it doesn't name
            aria-labelledby={nameId}
            checked={checked}
            onCheckedChange={onToggle}
          />
        </span>
      </label>
    </li>
  );
}

/** The thing and how much, which lunches it's for, and both amounts when the list says another */
function ItemWords({ item: { name, amount, meals, mismatch, tickedOff } }: { item: ShopItem }) {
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
          Ticked off now, goes back on{tickedOff.amount && ` with ${tickedOff.amount}`}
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
