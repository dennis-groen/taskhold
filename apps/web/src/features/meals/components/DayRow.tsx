import { UserAvatar } from "@/components/UserAvatar.tsx";
import { firstName } from "@/lib/shared-with.ts";
import { cn } from "cn";

import type { Cook, Meal } from "../meals.api.ts";

/**
 * One day's lunch in the week: the day, what's planned, and who's cooking. The picked day is
 * tinted; today says so; past days are dimmed.
 */
export function DayRow({
  day,
  today,
  picked,
  meal,
  cook,
  onTap,
}: {
  day: string;
  today: string;
  picked: boolean;
  meal: Meal | undefined;
  cook: Cook | null;
  onTap: () => void;
}) {
  const date = Temporal.PlainDate.from(day);
  const past = day < today;
  const isToday = day === today;

  return (
    <li>
      <button
        type="button"
        onClick={onTap}
        aria-pressed={picked}
        aria-current={isToday ? "date" : undefined}
        aria-label={`${date.toLocaleString("en", { weekday: "long", day: "numeric", month: "long" })}: ${
          meal ? meal.name : "nothing planned"
        }${cook ? `, ${cook.name} cooking` : ""}`}
        className={cn(
          "flex min-h-16 w-full items-center gap-4 px-5 py-2 text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-inset active:bg-muted",
          picked && "bg-area-tint",
          past && !picked && "opacity-60",
        )}
      >
        <span className="flex w-11 shrink-0 flex-col items-center leading-none">
          <span
            className={cn(
              "text-[0.75rem] font-[750] uppercase",
              isToday ? "text-area-fg" : "text-muted-foreground",
            )}
          >
            {date.toLocaleString("en", { weekday: "short" })}
          </span>
          <span
            className={cn(
              "mt-1 grid size-8 place-items-center rounded-full text-[1.0625rem] font-[750] tabular-nums",
              isToday && "bg-primary text-primary-foreground",
            )}
          >
            {date.day}
          </span>
        </span>
        <span className="min-w-0 flex-1">
          {meal ? (
            <span className="block truncate text-[1.0625rem] font-[650]">{meal.name}</span>
          ) : (
            <span className="block text-[0.9375rem] text-muted-foreground">Nothing planned</span>
          )}
          {meal && meal.ingredients.length > 0 && (
            <span className="block truncate text-[0.8125rem] text-muted-foreground">
              {meal.ingredients.length === 1
                ? "1 ingredient"
                : `${meal.ingredients.length} ingredients`}
            </span>
          )}
        </span>
        {cook && (
          <span className="flex shrink-0 items-center gap-1.5 text-[0.8125rem] font-[650] text-muted-foreground">
            <UserAvatar name={cook.name} image={cook.image} size="sm" />
            {firstName(cook.name)}
          </span>
        )}
      </button>
    </li>
  );
}
