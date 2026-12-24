import { useState, type ReactNode } from "react";

import { BasketIcon, CaretLeftIcon, CaretRightIcon } from "@/components/icons.ts";
import { AreaHeader, Count } from "@/components/layout/AreaHeader.tsx";
import { EmptyState } from "@/components/layout/EmptyState.tsx";
import { TwoColumns } from "@/components/layout/TwoColumns.tsx";
import { today as todayOnDevice } from "@/lib/dates.ts";
import { cn } from "cn";

import type { Cook } from "../meals.api.ts";
import { useMeals } from "../meals.hooks.ts";
import { shiftWeek, weekDays, weekOf } from "../meal-week.ts";
import { mealOn, weekBoard, type BoardDay } from "../week-board.ts";
import type { ShopMeal } from "../week-shop.ts";
import { EarlierDays } from "./EarlierDays.tsx";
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
  const open = plannedMeals.find((planned) => planned.id === openId) ?? null;
  const [starterOn, setStarterOn] = useState<string | null>(null);
  const board = weekBoard(week, today, { meals, plannedMeals }, starterOn);
  // The board decides where the starter is open; the page only remembers it for the next render
  if (board.starterOn !== starterOn) setStarterOn(board.starterOn);
  const shop = board.lunches.length > 0 && renderShopForWeek(board.lunches, board.name);

  const dayRow = ({ day: date, planned, meal }: BoardDay) => (
    <DayRow
      key={date}
      day={date}
      today={today}
      picked={date === day}
      afterPicked={date === Temporal.PlainDate.from(day).add({ days: 1 }).toString()}
      meal={meal}
      cook={planned?.cook ?? null}
      onTap={() => {
        if (planned) setOpenId(planned.id);
        else onSearch({ week, day: date, plan: true });
      }}
    />
  );

  const goToWeek = (weeks: number) => {
    onSearch({ week: shiftWeek(week, weeks) });
  };

  return (
    <>
      <AreaHeader
        title="Meals"
        meta={
          <>
            <Count value={board.plannedCount}>of 7 lunches planned</Count>
          </>
        }
        scene={
          <PlatesScene
            days={board.days.map(({ day: date, planned }) => ({
              date,
              planned: planned !== undefined,
            }))}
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
                disabled={!board.canGoBack}
                onClick={() => goToWeek(-1)}
              >
                <CaretLeftIcon weight="bold" className="size-5" />
              </WeekButton>
              {/* Far from this week, the label takes you back */}
              {board.farFromNow ? (
                <button
                  type="button"
                  onClick={() => onSearch({ week: weekOf(today) })}
                  className="flex flex-col items-center rounded-2xl border border-border px-4 py-1 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/80 active:bg-muted"
                >
                  <span aria-hidden className="text-[0.9375rem] font-[750]">
                    {board.label}
                  </span>
                  <span className="text-[0.75rem] font-[650] text-area-fg">Back to this week</span>
                </button>
              ) : (
                <p aria-hidden className="text-[0.9375rem] font-[750]">
                  {board.label}
                </p>
              )}
              {/* One region that stays, so each new week is read out */}
              <p aria-live="polite" className="sr-only">
                {board.label}
              </p>
              <WeekButton label="Week after" disabled={!board.canGoOn} onClick={() => goToWeek(1)}>
                <CaretRightIcon weight="bold" className="size-5" />
              </WeekButton>
            </nav>

            {/* Over the week on a phone, where the rows fill in under it; beside it when wide */}
            {board.offer && board.starterOn && (
              <WeekStarter
                offer={board.offer}
                today={today}
                onPlan={plan}
                className="mt-2 xl:hidden"
              />
            )}

            <div className="mt-2 card-group">
              {board.earlier.length > 0 && (
                <EarlierDays planned={board.earlierPlanned}>
                  {board.earlier.map(dayRow)}
                </EarlierDays>
              )}
              <ul aria-label="Lunches" className="py-1">
                {board.shown.map(dayRow)}
              </ul>
            </div>
          </>
        }
        side={
          <WeekSide
            starter={
              board.offer && (
                <WeekStarter
                  offer={board.offer}
                  today={today}
                  onPlan={plan}
                  className="max-xl:hidden"
                />
              )
            }
            shop={shop}
            empty={board.noShop}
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
        meal={open ? meals.find((meal) => meal.id === open.mealId) : undefined}
        meals={meals}
        weekDays={open ? weekDays(weekOf(open.day)) : []}
        plannedOn={(date) => mealOn(date, { meals, plannedMeals })?.name}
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
