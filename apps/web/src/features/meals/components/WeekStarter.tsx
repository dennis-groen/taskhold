import { useId } from "react";

import { Button } from "@/components/ui/button";
import { shortDate } from "@/lib/dates.ts";
import { cn } from "cn";

import type { StarterOffer } from "../week-starter.ts";

/**
 * Cook again chips that each put a meal on the week's next open day, from today on, without
 * opening its sheet, so the week fills in a few taps. `week-starter.ts` says what it offers and
 * when it shows. With nothing cooked before there's nothing to offer: each open day's + and the
 * dock's field say how to plan.
 */
export function WeekStarter({
  offer: { days, chips },
  today,
  onPlan,
  className,
}: {
  offer: StarterOffer;
  today: string;
  onPlan: (day: string, name: string) => void;
  className?: string;
}) {
  const titleId = useId();
  const day = days[0];
  if (!day) return null;

  return (
    <section aria-labelledby={titleId} className={cn("card-group bg-area-tint p-4", className)}>
      <h2 id={titleId} className="text-[1.375rem] font-[800] tracking-[-0.01em]">
        Plan the week
      </h2>
      <p aria-live="polite" className="mt-1 text-sm text-muted-foreground">
        Tap a lunch you've had to put it on {day === today ? "today" : shortDate(day)}.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {chips.map((meal) => (
          <Button
            key={meal.id}
            variant="chip"
            onClick={({ currentTarget: chip }) => {
              // The chip goes once planned: focus moves to the one beside it, or, when the card
              // closes (the week's last day, or no chip left), to the day it planned
              const beside = days[1]
                ? (chip.nextElementSibling ?? chip.previousElementSibling)
                : null;
              const to = beside ?? document.querySelector(`[data-day="${day}"]`);
              if (to instanceof HTMLElement) to.focus();
              onPlan(day, meal.name);
            }}
          >
            {meal.name}
          </Button>
        ))}
      </div>
    </section>
  );
}
