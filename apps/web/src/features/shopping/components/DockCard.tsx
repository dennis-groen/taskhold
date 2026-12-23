import type { ReactNode } from "react";

import { CheckCircleIcon, InfoIcon } from "@/components/icons.ts";
import { Button } from "@/components/ui/button";
import { firstName } from "@/lib/shared-with.ts";
import { cn } from "cn";

import type { Typed } from "../dock-typing.ts";
import type { Entry } from "../item-entry.ts";
import type { Clash, ClashChoice } from "../list-entry.ts";

const CARD =
  "mx-1 rounded-[18px] bg-card px-3.5 py-2.5 text-sm shadow-[0_1px_0_var(--dock-line)] transition-[opacity,translate] duration-200 ease-(--ease-out) starting:translate-y-1 starting:opacity-0 motion-reduce:transition-none";

/** For buttons beside the field: they don't take its focus, so the keyboard stays up */
function keepFocus(event: { preventDefault: () => void }) {
  event.preventDefault();
}

/** How many of several items the card names before it counts the rest */
const NAMED = 5;

/**
 * Above the dock's field while typing: what's on the list already that matches, then how what's
 * typed will be read ("Adds Oat milk · 2 to Dairy & Eggs", "Adds 3: milk, bread, eggs · 6").
 */
export function TypedCard({
  typed,
  goesTo,
  action,
}: {
  typed: Typed;
  /** The aisle one item goes to, or on the overview the list; null when neither is worth saying */
  goesTo: string | null;
  /** On the overview: open or make the list that's named */
  action: ReactNode;
}) {
  const { entry, several, onList, moreOnList, same } = typed;
  return (
    <div className={cn(CARD, "mb-1.5 space-y-1.5")}>
      <div aria-live="polite" className="space-y-1.5 text-muted-foreground">
        {onList.length > 0 && (
          <p className={LINE}>
            On the list:
            {onList.map((item) => (
              <Named key={item.id} entry={item} />
            ))}
            {moreOnList > 0 && ` and ${moreOnList} more`}
          </p>
        )}
        {entry && !same && (
          <p className={LINE}>
            Adds <Named entry={entry} />
            {goesTo && (
              <>
                to <Tag>{goesTo}</Tag>
              </>
            )}
          </p>
        )}
        {several.length > 0 && (
          <p className={LINE}>
            Adds {several.length}:
            {several.slice(0, NAMED).map((each) => (
              <Named key={each.name} entry={each} />
            ))}
            {several.length > NAMED && ` and ${several.length - NAMED} more`}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}

const LINE = "flex flex-wrap items-center gap-x-1.5 gap-y-1";

/** "Oat milk · 2" */
function Named({ entry }: { entry: Entry }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <Tag>{entry.name}</Tag>
      {entry.quantity && (
        <>
          · <Tag>{entry.quantity}</Tag>
        </>
      )}
    </span>
  );
}

function Tag({ children }: { children: ReactNode }) {
  return (
    <b className="min-w-0 rounded-md bg-muted px-1.5 py-0.5 font-[650] text-foreground wrap-anywhere">
      {children}
    </b>
  );
}

/**
 * Says for a moment where something just added went, when its row is out of sight: "Added Shampoo to
 * Personal care", with `show` to go there. In the dock rather than a toast, which would cover the
 * field for the next one.
 */
export function AddedCard({
  name,
  to,
  show,
}: {
  name: string;
  /** The aisle, or on the overview the list */
  to: string | null;
  show: ReactNode;
}) {
  return (
    <div className={cn(CARD, "mb-1.5 flex items-center gap-2 py-1")}>
      <CheckCircleIcon aria-hidden weight="fill" className="size-4 shrink-0 text-area-fg" />
      <output className="min-w-0 flex-1 truncate">
        Added <b className="font-[650]">{name}</b>
        {to && ` to ${to}`}
      </output>
      {show}
    </div>
  );
}

/**
 * The list has it already. Waiting: change its amount, or add it anyway. Ticked: put it back on
 * the list, or add a new row.
 */
export function ClashCard({
  clash: { item, nextAmount: nextQuantity },
  viewerId,
  onSettle,
}: {
  /** The open clash, with the item as it is now, following housemates' changes */
  clash: Clash;
  viewerId: string;
  onSettle: (choice: ClashChoice) => void;
}) {
  const ticker = item.checkedBy
    ? item.checkedBy.id === viewerId
      ? "You"
      : firstName(item.checkedBy.name)
    : "Someone";

  return (
    <output className={cn(CARD, "mb-1.5 block")}>
      <p className="flex items-start gap-2">
        <InfoIcon aria-hidden weight="bold" className="mt-0.5 size-4 shrink-0 text-area-fg" />
        <span className="min-w-0">
          <b className="font-[700]">{item.name} is already on the list</b>
          <span className="block text-[0.8125rem] text-muted-foreground">
            {item.checked
              ? `${ticker} ticked it. Untick it to get it again.`
              : item.quantity
                ? `Waiting, ${item.quantity}.`
                : "Still waiting to be bought."}
          </span>
        </span>
      </p>
      <div className="mt-2 flex gap-2">
        {item.checked ? (
          <Button
            size="sm"
            onMouseDown={keepFocus}
            onClick={() => onSettle("untick")}
            className="h-9 flex-1"
          >
            Untick {item.name}
          </Button>
        ) : (
          nextQuantity && (
            <Button
              size="sm"
              onMouseDown={keepFocus}
              onClick={() => onSettle("set-amount")}
              className="h-9 flex-1"
            >
              Make it {nextQuantity}
            </Button>
          )
        )}
        <Button
          size="sm"
          variant="secondary"
          onMouseDown={keepFocus}
          onClick={() => onSettle("add-another")}
          className="h-9 flex-1"
        >
          Add a new row
        </Button>
      </div>
    </output>
  );
}
