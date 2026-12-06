import { useState } from "react";

import { CaretLeftIcon, CaretRightIcon } from "@/components/icons.ts";
import { AreaHeader, Count } from "@/components/layout/AreaHeader.tsx";
import { today as todayOnDevice } from "@/lib/dates.ts";

import type { Cook } from "../meals.api.ts";
import { useMeals } from "../meals.hooks.ts";
import { canShowWeek, shiftWeek, weekDays, weekOf } from "../meal-week.ts";
import { DayRow } from "./DayRow.tsx";
import { MealSheet, type SendToList } from "./MealSheet.tsx";
import { PlanSheet } from "./PlanSheet.tsx";
import { m } from "@/paraglide/messages.js";

/**
 * The household's lunches for one week, Monday to Sunday. Tapping an empty day plans it; tapping
 * a planned day opens its meal, and so does planning one. Past days are muted but can still be
 * changed.
 */
export function MealsPage({
  week,
  day,
  planning,
  members,
  sendToList,
  onSearch,
}: {
  /** The Monday of the week shown */
  week: string;
  /** The day picked, which the dock's field plans */
  day: string;
  /** Whether the planning sheet is open, for `day` */
  planning: boolean;
  members: Cook[];
  sendToList: SendToList;
  /**
   * Shows a week, and opens the planning sheet for a day in it. Without a day, the week's next day
   * with nothing planned is picked (`shownWeek`), so a day is only in the address while it's
   * being planned.
   */
  onSearch: (search: { week: string; day?: string; plan?: true }) => void;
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
    onSearch({ week: shiftWeek(week, weeks) });
  };

  return (
    <>
      <AreaHeader
        title={m.meals_title()}
        meta={
          <>
            <Count value={plannedCount}>{m.meals_planned_of_7({ count: plannedCount })}</Count>
          </>
        }
      />

      <nav aria-label={m.meals_weeks()} className="mt-3 flex items-center justify-between gap-2">
        <WeekButton
          label={m.meals_week_before()}
          disabled={!canShowWeek(shiftWeek(week, -1), today)}
          onClick={() => goToWeek(-1)}
        >
          <CaretLeftIcon weight="bold" className="size-5" />
        </WeekButton>
        {/* Far from this week, the label takes you back */}
        {Math.abs(weeksFrom(today, week)) > 1 ? (
          <button
            type="button"
            onClick={() => onSearch({ week: weekOf(today) })}
            className="flex flex-col items-center rounded-2xl border border-border px-4 py-1 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/80 active:bg-muted"
          >
            <span aria-hidden className="text-[0.9375rem] font-[750]">
              {weekLabel(week, today)}
            </span>
            <span className="text-[0.75rem] font-[650] text-area-fg">
              {m.meals_back_to_this_week()}
            </span>
          </button>
        ) : (
          <p aria-hidden className="text-[0.9375rem] font-[750]">
            {weekLabel(week, today)}
          </p>
        )}
        {/* One region that stays, so each new week is read out */}
        <p aria-live="polite" className="sr-only">
          {weekLabel(week, today)}
        </p>
        <WeekButton
          label={m.meals_week_after()}
          disabled={!canShowWeek(shiftWeek(week, 1), today)}
          onClick={() => goToWeek(1)}
        >
          <CaretRightIcon weight="bold" className="size-5" />
        </WeekButton>
      </nav>

      <ul aria-label={m.meals_lunches()} className="-mx-4 mt-1 sm:-mx-6 lg:mx-0">
        {days.map((date) => {
          const planned = plannedOn(date);
          return (
            <DayRow
              key={date}
              day={date}
              today={today}
              picked={date === day}
              afterPicked={date === Temporal.PlainDate.from(day).add({ days: 1 }).toString()}
              meal={planned ? mealOf(planned.mealId) : undefined}
              cook={planned?.cook ?? null}
              onTap={() => {
                if (planned) setOpenId(planned.id);
                else onSearch({ week, day: date, plan: true });
              }}
            />
          );
        })}
      </ul>
      {plannedCount === 0 && days.some((date) => date >= today) && (
        <p className="mt-4 px-1 text-[0.9375rem] text-pretty text-muted-foreground">
          {m.meals_nothing_planned_yet()}
        </p>
      )}

      <PlanSheet
        day={day}
        today={today}
        open={planning}
        onOpenChange={(show) => onSearch(show ? { week, day, plan: true } : { week })}
        onPlanned={setOpenId}
      />

      <MealSheet
        planned={open}
        meal={open ? mealOf(open.mealId) : undefined}
        meals={meals}
        weekDays={open ? weekDays(weekOf(open.day)) : []}
        plannedOn={(date) => {
          const other = plannedOn(date);
          return other ? mealOf(other.mealId)?.name : undefined;
        }}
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

/** "This week", "Next week", "Last week", or "7–13 Dec" */
function weekLabel(week: string, today: string): string {
  const weeks = weeksFrom(today, week);
  if (weeks === 0) return m.meals_this_week();
  if (weeks === 1) return m.meals_next_week();
  if (weeks === -1) return m.meals_last_week();
  const monday = Temporal.PlainDate.from(week);
  const sunday = monday.add({ days: 6 });
  // "16–22 Nov", or "30 Nov – 6 Dec" across two months
  if (monday.month === sunday.month) return `${monday.day}–${dayMonth(sunday)}`;
  return `${dayMonth(monday)} – ${dayMonth(sunday)}`;
}

/** "7 Dec" */
function dayMonth(date: Temporal.PlainDate): string {
  return date.toLocaleString("en-GB", { day: "numeric", month: "short" });
}

/** Whole weeks from this week to `week`: negative for weeks before */
function weeksFrom(today: string, week: string): number {
  return Temporal.PlainDate.from(weekOf(today)).until(week, { largestUnit: "days" }).days / 7;
}
