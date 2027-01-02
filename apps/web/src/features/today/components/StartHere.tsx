import { Link, type LinkProps } from "@tanstack/react-router";

import {
  BasketIcon,
  BroomIcon,
  CaretRightIcon,
  UserPlusIcon,
  type Icon,
} from "@/components/icons.ts";
import { GroupHeading } from "@/components/layout/Group.tsx";
import { cn } from "cn";

import type { Starter } from "@taskhold/core/features/today/today-start.ts";

const STARTERS: Record<
  Starter,
  { to: LinkProps["to"]; icon: Icon; tile: string; title: string; sub: string }
> = {
  list: {
    to: "/lists",
    icon: BasketIcon,
    tile: "bg-(--shop-tint) text-(--shop-fg)",
    title: "Make a shopping list",
    sub: "It sorts itself by aisle",
  },
  chore: {
    to: "/chores",
    icon: BroomIcon,
    tile: "bg-(--cho-tint) text-(--cho-fg)",
    title: "Add your first chore",
    sub: "One-off or repeating",
  },
  invite: {
    to: "/invite",
    icon: UserPlusIcon,
    tile: "bg-(--home-tint) text-(--home-fg)",
    title: "Invite the people you live with",
    sub: "Everyone sees the same lists",
  },
};

export function StartHere({ starters }: { starters: Starter[] }) {
  if (starters.length === 0) return null;
  return (
    <section aria-labelledby="start-here">
      <GroupHeading id="start-here">Start here</GroupHeading>
      <ul className="card-group">
        {starters.map((starter) => {
          const { to, icon: StarterIcon, tile, title, sub } = STARTERS[starter];
          return (
            <li
              key={starter}
              className="relative before:absolute before:top-0 before:right-0 before:left-17 before:h-px before:bg-border first:before:hidden"
            >
              <Link
                to={to}
                className="flex min-h-15 items-center gap-3 rounded-lg px-4 py-2 outline-none transition-colors duration-150 focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-inset active:bg-muted/60"
              >
                <span
                  aria-hidden
                  className={cn("grid size-10 shrink-0 place-items-center rounded-[12px]", tile)}
                >
                  <StarterIcon className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[1.0625rem] leading-snug font-[680]">{title}</span>
                  <span className="block text-sm text-muted-foreground">{sub}</span>
                </span>
                <CaretRightIcon
                  aria-hidden
                  weight="bold"
                  className="size-3.5 shrink-0 text-muted-foreground"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
