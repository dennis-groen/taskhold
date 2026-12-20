import { useState } from "react";

import { Button } from "@/components/ui/button";
import { shortDate } from "@/lib/dates.ts";

import { cookAgain } from "../cook-again.ts";
import { useMeals } from "../meals.hooks.ts";
import { openDays, starterWeek } from "../week-starter.ts";

/** Most chips at once: enough for a week, few enough to read at a glance */
const MAX_CHIPS = 6;

/**
 * On a week with nothing planned yet, Cook again chips that each put a meal on the next open day,
 * from today on, without opening its sheet, so the week fills in a few taps and its rows fill in
 * under the card. `week-starter.ts` says when it shows. With nothing cooked before there's nothing
 * to offer: each open day's + and the dock's field say how to plan.
 */
export function WeekStarter({
  week,
  today,
  plannedCount,
}: {
  week: string;
  today: string;
  /** Lunches planned in `week` */
  plannedCount: number;
}) {
  const { meals, plannedMeals, plan } = useMeals();
  const days = openDays(
    week,
    today,
    plannedMeals.map((planned) => planned.day),
  );
  const [openOn, setOpenOn] = useState<string | null>(null);
  const next = starterWeek(openOn, week, plannedCount, days);
  if (next !== openOn) setOpenOn(next);

  const day = days[0];
  // What's planned in this week rests, so a chip goes once its meal is on a day
  const chips = cookAgain({ meals, planned: plannedMeals, today, week }).slice(0, MAX_CHIPS);
  if (!next || !day || chips.length === 0) return null;

  return (
    <section aria-labelledby="week-starter" className="mt-2 card-group bg-area-tint p-4">
      <h2 id="week-starter" className="text-[1.375rem] font-[800] tracking-[-0.01em]">
        Plan the week
      </h2>
      <p aria-live="polite" className="mt-1 text-sm text-muted-foreground">
        Tap a lunch you've had to put it on{" "}
        <b className="text-foreground">{day === today ? "today" : shortDate(day)}</b>.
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
              (to as HTMLElement | null)?.focus();
              plan(day, meal.name);
            }}
          >
            {meal.name}
          </Button>
        ))}
      </div>
    </section>
  );
}
