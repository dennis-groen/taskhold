import { useId } from "react";

import { BasketIcon, CaretDownIcon } from "@/components/icons.ts";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "cn";

import type { BuyAgainChip } from "@taskhold/core/features/shopping/buy-again-chips.ts";
import { FIRST_LIST } from "@taskhold/core/features/shopping/item-adding.ts";
import { BuyAgainChips } from "./BuyAgainChips.tsx";
import { ListChoices } from "./ListPicker.tsx";

type ListName = { id: string; name: string };

export function ItemDetails({
  lists,
  target,
  onPickList,
  chips,
  chipsLabel,
  chipsToggle,
  onTapChip,
}: {
  lists: readonly ListName[];
  target: ListName | null;
  onPickList: (listId: string) => void;
  chips: readonly BuyAgainChip[];
  chipsLabel: string;
  chipsToggle: boolean;
  onTapChip: (name: string) => void;
}) {
  const headingId = useId();
  return (
    <>
      <ListTile lists={lists} target={target} onPick={onPickList} />
      {chips.length > 0 && (
        <>
          <h3 id={headingId} className="mt-3 text-sm font-[700]">
            {chipsLabel}
          </h3>
          <BuyAgainChips
            chips={chips}
            label={chipsLabel}
            onTap={onTapChip}
            toggles={chipsToggle}
            className="-mx-5 mt-1 scroll-px-5 px-5"
          />
        </>
      )}
    </>
  );
}

const TILE = "flex min-h-12 w-full items-center gap-4 rounded-[16px] bg-muted px-3.5 text-left";

function ListTile({
  lists,
  target,
  onPick,
}: {
  lists: readonly ListName[];
  target: ListName | null;
  onPick: (listId: string) => void;
}) {
  const label = (
    <span className="flex shrink-0 items-center gap-1.5 text-[0.8125rem] font-[600] text-muted-foreground">
      <BasketIcon aria-hidden weight="bold" className="size-4" />
      {target ? "List" : "New list"}
    </span>
  );
  const name = (
    <span className="min-w-0 flex-1 truncate text-right text-[1.0625rem] font-[750]">
      {target?.name ?? FIRST_LIST}
    </span>
  );
  if (!target || lists.length < 2) {
    return (
      <p className={TILE}>
        {label}
        {name}
      </p>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          TILE,
          "outline-none transition-[scale] duration-150 ease-(--ease-out) focus-visible:ring-3 focus-visible:ring-ring/80 active:scale-[0.98] motion-reduce:active:scale-100",
        )}
      >
        {label}
        {name}
        <CaretDownIcon
          aria-hidden
          weight="bold"
          className="-ml-2 size-4 shrink-0 text-muted-foreground"
        />
      </DropdownMenuTrigger>
      <ListChoices lists={lists} value={target.id} onChange={onPick} />
    </DropdownMenu>
  );
}
