import { useState, type ReactNode } from "react";

import { BasketIcon, CaretLeftIcon, CaretRightIcon } from "@/components/icons.ts";
import { AreaHeader, Count } from "@/components/layout/AreaHeader.tsx";
import { EmptyState } from "@/components/layout/EmptyState.tsx";
import { TwoColumns } from "@/components/layout/TwoColumns.tsx";
import { today as todayOnDevice } from "@/lib/dates.ts";
import { cn } from "cn";

import type { Cook } from "../meals.api.ts";
import { useMeals } from "../meals.hooks.ts";
import { canShowWeek, foldEarlier, shiftWeek, weekDays, weekOf } from "../meal-week.ts";
import { EarlierDays } from "./EarlierDays.tsx";
import { lunchesToShopFor, noShopText, type ShopMeal } from "../week-shop.ts";
import { starterOffer, starterWeek } from "../week-starter.ts";
import { DayRow } from "./DayRow.tsx";
import { MealSheet, type SendToList } from "./MealSheet.tsx";
import { PlanSheet } from "./PlanSheet.tsx";
import { PlatesScene } from "./PlatesScene.tsx";
import { WeekStarter } from "./WeekStarter.tsx";

/**
 * The household's lunches for one week, Monday to Sunday. Tapping an empty day plans it; tapping
 * a planned day opens its meal, and so does planning one. This week's past days fold under one
 * row; they can still be changed. On a wide screen, Cook again and the week's shop sit beside it.
 */
export function MealsPage({
  week,
  day,
  planning,
  members,
  sendToList,
  renderShopForWeek,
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
  /** The row under the week that shops for its lunches still to come, given their ingredients */
  renderShopForWeek: (lunches: ShopMeal[], weekName: string) => ReactNode;
  /**
   * Shows a week, and opens the planning sheet for a day in it. Without a day, the week's next day
   * with nothing planned is picked (`shownWeek`), so a day is only in the address while it's
   * being planned.
   */
  onSearch: (search: { week: string; day?: string; plan?: true }) => void;
}) {
  const { meals, plannedMeals, plan, ...commands } = useMeals();
  const [openId, setOpenId] = useState<string | null>(null);
  const today = todayOnDevice();
  const days = weekDays(week);
  const plannedOn = (date: string) => plannedMeals.find((planned) => planned.day === date);
  const mealOf = (mealId: string) => meals.find((meal) => meal.id === mealId);
  const plannedCount = days.filter(plannedOn).length;
  const open = plannedMeals.find((planned) => planned.id === openId) ?? null;

  const lunches = lunchesToShopFor(days, today, { meals, plannedMeals });
  const { earlier, days: shownDays } = foldEarlier(days, today);

  const shop = lunches.length > 0 && renderShopForWeek(lunches, weekName(week, today));
  const offer = starterOffer(week, today, { meals, plannedMeals });
  const [starterOn, setStarterOn] = useState<string | null>(null);
  const nextStarterOn = starterWeek(starterOn, week, plannedCount, offer?.days ?? []);
  if (nextStarterOn !== starterOn) setStarterOn(nextStarterOn);

  const dayRow = (date: string) => {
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
  };

  const goToWeek = (weeks: number) => {
    onSearch({ week: shiftWeek(week, weeks) });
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
        scene={
          <PlatesScene
            days={days.map((date) => ({ date, planned: plannedOn(date) !== undefined }))}
            today={today}
          />
        }
      />

      <TwoColumns
        main={
          <>
            <nav aria-label="Weeks" className="mt-3 flex items-center justify-between gap-2">
              <WeekButton
                label="Week before"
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
                  <span className="text-[0.75rem] font-[650] text-area-fg">Back to this week</span>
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
                label="Week after"
                disabled={!canShowWeek(shiftWeek(week, 1), today)}
                onClick={() => goToWeek(1)}
              >
                <CaretRightIcon weight="bold" className="size-5" />
              </WeekButton>
            </nav>

            {/* Over the week on a phone, where the rows fill in under it; beside it when wide */}
            {offer && nextStarterOn && (
              <WeekStarter offer={offer} today={today} onPlan={plan} className="mt-2 xl:hidden" />
            )}

            <div className="mt-2 card-group">
              {earlier.length > 0 && (
                <EarlierDays planned={earlier.filter(plannedOn).length}>
                  {earlier.map(dayRow)}
                </EarlierDays>
              )}
              <ul aria-label="Lunches" className="py-1">
                {shownDays.map(dayRow)}
              </ul>
            </div>
          </>
        }
        side={
          <WeekSide
            starter={
              offer && (
                <WeekStarter offer={offer} today={today} onPlan={plan} className="max-xl:hidden" />
              )
            }
            shop={shop}
            empty={noShopText(days, today, lunches.length)}
          />
        }
      />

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

/**
 * What goes with the week: Cook again (on a phone it's over the week instead) and the week's shop.
 * Beside the week it's never without something, so the page keeps its width from week to week, and
 * its first card lines up with the week's, under the week's name.
 */
function WeekSide({
  starter,
  shop,
  empty,
}: {
  starter: ReactNode;
  shop: ReactNode;
  empty: string;
}) {
  return (
    <div className="xl:pt-16">
      {starter}
      {shop && <div className={cn("mt-3", !starter && "xl:mt-0")}>{shop}</div>}
      {!starter && !shop && (
        <EmptyState icon={BasketIcon} className="max-xl:hidden">
          {empty}
        </EmptyState>
      )}
    </div>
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
  if (weeks === 0) return "This week";
  if (weeks === 1) return "Next week";
  if (weeks === -1) return "Last week";
  const monday = Temporal.PlainDate.from(week);
  const sunday = monday.add({ days: 6 });
  // "16–22 Nov", or "30 Nov – 6 Dec" across two months
  if (monday.month === sunday.month) return `${monday.day}–${dayMonth(sunday)}`;
  return `${dayMonth(monday)} – ${dayMonth(sunday)}`;
}

/** The same in a sentence: "Shop for this week", "Shop for 7–13 Dec" */
function weekName(week: string, today: string): string {
  return Math.abs(weeksFrom(today, week)) > 1
    ? weekLabel(week, today)
    : weekLabel(week, today).toLowerCase();
}

/** "7 Dec" */
function dayMonth(date: Temporal.PlainDate): string {
  return date.toLocaleString("en-GB", { day: "numeric", month: "short" });
}

/** Whole weeks from this week to `week`: negative for weeks before */
function weeksFrom(today: string, week: string): number {
  return Temporal.PlainDate.from(weekOf(today)).until(week, { largestUnit: "days" }).days / 7;
}
