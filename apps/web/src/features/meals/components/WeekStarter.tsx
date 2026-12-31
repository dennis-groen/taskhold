import { useId } from "react";

import { Button } from "@/components/ui/button";
import { shortDate } from "@taskhold/core/lib/dates.ts";
import { cn } from "cn";

import type { StarterOffer } from "@taskhold/core/features/meals/week-board.ts";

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
