import { useState } from "react";

import { CaretLeftIcon, CaretRightIcon } from "@/components/icons.ts";
import { AreaHeader, Count } from "@/components/layout/AreaHeader.tsx";
import { today as todayOnDevice } from "@/lib/dates.ts";

import type { Cook } from "../meals.api.ts";
import { useMeals } from "../meals.hooks.ts";
import { canShowWeek, shiftWeek, weekDays, weekOf } from "../meal-week.ts";
import { DayRow } from "./DayRow.tsx";
import { MealSheet, type SendToList } from "./MealSheet.tsx";

/**
 * The household's lunches for one week, Monday to Sunday. Tapping a day picks it for the dock's
 * field; tapping a planned day opens its meal. Past days are dimmed but can still be changed.
 */
export function MealsPage({
  week,
  day,
  members,
  sendToList,
  onPick,
}: {
  /** The Monday of the week shown */
  week: string;
  /** The day picked, which the dock's field plans */
  day: string;
  members: Cook[];
  sendToList: SendToList;
  /** Picks a day (and the week it's in) */
  onPick: (pick: { week: string; day: string }) => void;
}) {
  const { meals, plannedMeals, plan: _plan, ...commands } = useMeals();
  const [openId, setOpenId] = useState<string | null>(null);
  const today = todayOnDevice();
  const days = weekDays(week);
  const plannedOn = (date: string) => plannedMeals.find((planned) => planned.day === date);
  const mealOf = (mealId: string) => meals.find((meal) => meal.id === mealId);
  const plannedCount = days.filter(plannedOn).length;
  const open = plannedMeals.find((planned) => planned.id === openId) ?? null;

  const goToWeek = (weeks: number) => {
    const next = shiftWeek(week, weeks);
    onPick({ week: next, day: next === weekOf(today) ? today : next });
  };

  return (
    <>
      <AreaHeader
        title="Meals"
        meta={
          <>
            <Count value={plannedCount}>of 7 lunches planned</Count>
          </>
        }
      />

      <nav aria-label="Weeks" className="mt-3 flex items-center justify-between gap-2">
        <WeekButton
          label="Week before"
          disabled={!canShowWeek(shiftWeek(week, -1), today)}
          onClick={() => goToWeek(-1)}
        >
          <CaretLeftIcon weight="bold" className="size-5" />
        </WeekButton>
        <p className="text-[0.9375rem] font-[750]" aria-live="polite">
          {weekLabel(week, today)}
        </p>
        <WeekButton
          label="Week after"
          disabled={!canShowWeek(shiftWeek(week, 1), today)}
          onClick={() => goToWeek(1)}
        >
          <CaretRightIcon weight="bold" className="size-5" />
        </WeekButton>
      </nav>

      <ul aria-label="Lunches" className="-mx-4 mt-1 sm:-mx-6 lg:mx-0">
        {days.map((date) => {
          const planned = plannedOn(date);
          return (
            <DayRow
              key={date}
              day={date}
              today={today}
              picked={date === day}
              meal={planned ? mealOf(planned.mealId) : undefined}
              cook={planned?.cook ?? null}
              onTap={() => {
                onPick({ week, day: date });
                if (planned) setOpenId(planned.id);
              }}
            />
          );
        })}
      </ul>
      <p className="mt-3 px-1 text-[0.8125rem] text-pretty text-muted-foreground">
        Pick a day, then plan it with the field below. Meals you've had come back as Cook again.
      </p>

      <MealSheet
        planned={open}
        meal={open ? mealOf(open.mealId) : undefined}
        meals={meals}
        weekDays={open ? weekDays(weekOf(open.day)) : []}
        today={today}
        members={members}
        sendToList={sendToList}
        commands={commands}
        onClose={() => setOpenId(null)}
      />
    </>
  );
}

function WeekButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  /** At the end of the year of lunches kept */
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-11 place-items-center rounded-full text-area-fg disabled:opacity-30 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/80 active:bg-muted"
    >
      {children}
    </button>
  );
}

/** "This week", "Next week", "Last week", or "7 – 13 Dec" */
function weekLabel(week: string, today: string): string {
  const weeks =
    Temporal.PlainDate.from(weekOf(today)).until(week, { largestUnit: "days" }).days / 7;
  if (weeks === 0) return "This week";
  if (weeks === 1) return "Next week";
  if (weeks === -1) return "Last week";
  const monday = Temporal.PlainDate.from(week);
  const sunday = monday.add({ days: 6 });
  return `${dayMonth(monday)} – ${dayMonth(sunday)}`;
}

/** "7 Dec" */
function dayMonth(date: Temporal.PlainDate): string {
  return date.toLocaleString("en-GB", { day: "numeric", month: "short" });
}
