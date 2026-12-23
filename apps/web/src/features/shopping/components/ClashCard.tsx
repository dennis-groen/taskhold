import { InfoIcon } from "@/components/icons.ts";
import { Button } from "@/components/ui/button";
import { firstName } from "@/lib/shared-with.ts";

import { keepFocus } from "../keep-focus.ts";
import type { Clash, ClashChoice } from "../list-entry.ts";
import { DockCard } from "./DockCard.tsx";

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
    <DockCard>
      <output className="flex items-start gap-2">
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
      </output>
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
    </DockCard>
  );
}
