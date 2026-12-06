import { PlusIcon } from "@/components/icons.ts";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { firstName } from "@/lib/shared-with.ts";
import { cn } from "cn";

import type { Cook, Meal } from "../meals.api.ts";
import { m } from "@/paraglide/messages.js";

/**
 * One day's lunch in the week: the day, what's planned, and who's cooking. Tapping it opens the
 * meal, or plans an empty day. The day the dock plans is tinted; today is marked; past days are
 * muted.
 */
export function DayRow({
  day,
  today,
  picked,
  afterPicked,
  meal,
  cook,
  onTap,
}: {
  day: string;
  today: string;
  picked: boolean;
  /** The day after the picked one, whose line would touch the picked day's tint */
  afterPicked: boolean;
  meal: Meal | undefined;
  cook: Cook | null;
  onTap: () => void;
}) {
  const date = Temporal.PlainDate.from(day);
  const past = day < today;
  const isToday = day === today;

  return (
    <li
      className={cn(
        "relative px-2 before:absolute before:top-0 before:right-5 before:left-[5rem] before:h-px before:bg-border first:before:hidden",
        (picked || afterPicked) && "before:hidden",
      )}
    >
      <button
        data-day={day}
        type="button"
        onClick={onTap}
        aria-haspopup="dialog"
        aria-current={isToday ? "date" : undefined}
        aria-label={dayLabel({ day, past, meal, cook })}
        className={cn(
          "relative flex min-h-16 w-full items-center gap-4 rounded-2xl px-3 py-2 text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-inset active:bg-muted",
          picked && "bg-area-tint",
        )}
      >
        <DayDate date={date} isToday={isToday} past={past} />
        <span className="min-w-0 flex-1">
          {meal ? (
            <span
              className={cn(
                "block truncate text-[1.0625rem] font-[650]",
                past && "text-muted-foreground",
              )}
            >
              {meal.name}
            </span>
          ) : (
            <span className="block text-[0.9375rem] text-muted-foreground">
              {m.meals_nothing_planned()}
            </span>
          )}
          {meal && meal.ingredients.length > 0 && (
            <span className="block truncate text-[0.8125rem] text-muted-foreground">
              {m.meals_ingredient_count({ count: meal.ingredients.length })}
            </span>
          )}
        </span>
        {cook && (
          <span className="flex shrink-0 items-center gap-1.5 text-[0.8125rem] font-[650] text-muted-foreground">
            <UserAvatar name={cook.name} image={cook.image} size="sm" />
            {firstName(cook.name)}
          </span>
        )}
        {!meal && !past && (
          <PlusIcon aria-hidden weight="bold" className="size-5 shrink-0 text-area-fg" />
        )}
      </button>
    </li>
  );
}

/** "Thursday 3 December: Lasagne, Sam Lee cooking", and ", past" for a day gone by */
function dayLabel({
  day,
  past,
  meal,
  cook,
}: {
  day: string;
  past: boolean;
  meal: Meal | undefined;
  cook: Cook | null;
}): string {
  const date = Temporal.PlainDate.from(day).toLocaleString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const count = meal?.ingredients.length ?? 0;
  const what = !meal
    ? m.meals_label_nothing()
    : count === 0
      ? meal.name
      : m.meals_label_ingredients({ name: meal.name, count });
  const when = past ? m.meals_label_past({ date }) : date;
  return cook
    ? m.meals_label_cooking({ day: when, what, cook: cook.name })
    : m.meals_label({ day: when, what });
}

/** The weekday over the date's number, with today's number in a circle */
function DayDate({
  date,
  isToday,
  past,
}: {
  date: Temporal.PlainDate;
  isToday: boolean;
  past: boolean;
}) {
  return (
    <span className="flex w-11 shrink-0 flex-col items-center leading-none">
      <span
        className={cn(
          "text-[0.75rem] font-[750] uppercase",
          isToday ? "text-area-fg" : "text-muted-foreground",
        )}
      >
        {date.toLocaleString("en-GB", { weekday: "short" })}
      </span>
      <span
        className={cn(
          "mt-1 grid size-8 place-items-center rounded-full text-[1.0625rem] font-[750] tabular-nums",
          isToday && "bg-primary text-primary-foreground",
          past && "text-muted-foreground",
        )}
      >
        {date.day}
      </span>
    </span>
  );
}
