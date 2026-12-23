import { Fragment, type ReactNode } from "react";

import { DotsThreeIcon } from "@/components/icons.ts";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "cn";

import { formatMenuLabel, groupMenuItems, type MoreMenuItem } from "./more-menu-groups.ts";

/**
 * The ⋯ button and its menu: the actions on a row or a page that don't deserve a button of their
 * own. Items declare their semantic `group` (`open`, `edit`, `create`, `move`, `copy`, `danger`)
 * so ordering, separators, destructive styling, and dialog ellipses stay consistent everywhere.
 */
export function MoreMenu({
  label,
  items,
  face,
  heading,
  onSlab = false,
  className,
}: {
  /** Names the button for screen readers: "More for Groceries" */
  label: string;
  items: MoreMenuItem[];
  /** In place of the ⋯, e.g. whose menu it is */
  face?: ReactNode;
  /** Above the actions, e.g. who is signed in */
  heading?: ReactNode;
  /** Sits on an area's colour, so it takes the slab's text colour */
  onSlab?: boolean;
  className?: string;
}) {
  const sections = groupMenuItems(items);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={label}
        className={cn(
          "grid size-11 shrink-0 place-items-center rounded-[14px] outline-none transition-[background-color,scale] duration-150 ease-(--ease-out) focus-visible:ring-3 active:scale-[0.94] motion-reduce:active:scale-100",
          onSlab
            ? "text-area-on hover:bg-area-on/12 focus-visible:ring-area-on/70 data-popup-open:bg-area-on/15"
            : "text-muted-foreground hover:bg-muted focus-visible:ring-ring/80 data-popup-open:bg-muted data-popup-open:text-foreground",
          className,
        )}
      >
        {face ?? <DotsThreeIcon weight="bold" className="size-6" />}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={6}
        className="w-auto min-w-56 rounded-[18px] bg-popover p-1.5 shadow-[0_18px_40px_-16px_rgb(0_0_0/0.35)] ring-1 ring-border transition-[opacity,scale] duration-150 ease-(--ease-out) before:hidden data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:transition-none"
      >
        {heading && (
          <DropdownMenuGroup>
            <DropdownMenuLabel className="max-w-72 px-3 pt-2 pb-1.5">{heading}</DropdownMenuLabel>
          </DropdownMenuGroup>
        )}
        {sections.map((section, index) => (
          <Fragment key={section.group}>
            {index > 0 && <DropdownMenuSeparator className="mx-2 my-1" />}
            {section.items.map((item) => (
              <Item key={`${item.group}:${item.label}`} {...item} />
            ))}
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Item({ group, label, icon: ItemIcon, onSelect, opensDialog, disabled }: MoreMenuItem) {
  return (
    <DropdownMenuItem
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        "min-h-11 gap-3 rounded-xl px-3 text-[0.9375rem] font-[550]",
        group === "danger" && "text-destructive",
      )}
    >
      <ItemIcon aria-hidden className="size-5" />
      {formatMenuLabel(label, opensDialog)}
    </DropdownMenuItem>
  );
}
