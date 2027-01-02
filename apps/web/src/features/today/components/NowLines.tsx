import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import {
  BasketIcon,
  CaretRightIcon,
  ForkKnifeIcon,
  SuitcaseRollingIcon,
  type Icon,
} from "@/components/icons.ts";
import { cn } from "cn";

import type { NowLine } from "@taskhold/core/features/today/today-now.ts";

const LOOK: Record<NowLine["about"], { icon: Icon; color: string }> = {
  lunch: { icon: ForkKnifeIcon, color: "text-(--meal-fg)" },
  shopping: { icon: BasketIcon, color: "text-(--shop-fg)" },
  away: { icon: SuitcaseRollingIcon, color: "text-(--home-fg)" },
};

export function NowLines({
  label,
  lines,
  className,
}: {
  label: string;
  lines: NowLine[];
  className?: string;
}) {
  if (lines.length === 0) return null;
  return (
    <ul aria-label={label} className={className}>
      {lines.map((line) => {
        const { icon: LineIcon, color } = LOOK[line.about];
        return (
          <li
            key={line.id}
            className="relative before:absolute before:top-0 before:right-0 before:left-12 before:h-px before:bg-border first:before:hidden"
          >
            <NowLink goesTo={line.goesTo}>
              <LineIcon aria-hidden weight="bold" className={cn("size-5 shrink-0", color)} />
              <span className="min-w-0 flex-1">
                <span className="block font-bold wrap-break-word">{line.title}</span>
                <span
                  className={cn(
                    "block wrap-break-word",
                    line.asks ? cn("font-[650]", color) : "text-muted-foreground",
                  )}
                >
                  {line.detail}
                </span>
              </span>
              <CaretRightIcon
                aria-hidden
                weight="bold"
                className="size-3.5 shrink-0 text-muted-foreground"
              />
            </NowLink>
          </li>
        );
      })}
    </ul>
  );
}

function NowLink({ goesTo, children }: { goesTo: NowLine["goesTo"]; children: ReactNode }) {
  const look =
    "flex min-h-[2.875rem] items-center gap-3 rounded-lg px-4 py-1 text-[0.9375rem] leading-snug outline-none transition-opacity duration-150 focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-inset active:opacity-60";
  switch (goesTo.page) {
    case "list":
      return (
        <Link
          to="/lists/$listId"
          params={{ listId: goesTo.listId }}
          state={{ startsAdding: goesTo.adds }}
          className={look}
        >
          {children}
        </Link>
      );
    case "meals":
      return (
        <Link
          to="/meals"
          search={{ week: goesTo.day, day: goesTo.day, plan: goesTo.plan || undefined }}
          className={look}
        >
          {children}
        </Link>
      );
    case "away":
      return (
        <Link to="/household/away" className={look}>
          {children}
        </Link>
      );
  }
}
