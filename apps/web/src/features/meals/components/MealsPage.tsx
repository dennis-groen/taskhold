import { useState, type ReactNode } from "react";

import { BasketIcon, CaretLeftIcon, CaretRightIcon } from "@/components/icons.ts";
import { AreaHeader, Count } from "@/components/layout/AreaHeader.tsx";
import { EmptyState } from "@/components/layout/EmptyState.tsx";
import { TwoColumns } from "@/components/layout/TwoColumns.tsx";
import { today as todayOnDevice } from "@taskhold/core/lib/dates.ts";
import { cn } from "cn";

import type { Cook } from "@taskhold/core/features/meals/meals.api.ts";
import { useMeals } from "@taskhold/core/features/meals/meals.hooks.ts";
import { shiftWeek, weekDays, weekOf } from "@taskhold/core/features/meals/meal-week.ts";
import { mealOn, weekBoard, type BoardDay } from "@taskhold/core/features/meals/week-board.ts";
import type { SendLists, ShopMeal } from "@taskhold/core/features/meals/meal-send.ts";
import { EarlierDays } from "./EarlierDays.tsx";
import { DayRow } from "./DayRow.tsx";
import { MealSheet } from "./MealSheet.tsx";
import { PlanSheet } from "./PlanSheet.tsx";
import { PlatesScene } from "./PlatesScene.tsx";
import { WeekStarter } from "./WeekStarter.tsx";

export function MealsPage({
  week,
  day,
  planning,
  members,
  sendLists,
  renderShopForWeek,
  onSearch,
}: {
  week: string;
  day: string;
  planning: boolean;
  members: Cook[];
  sendLists: SendLists;
  renderShopForWeek: (lunches: ShopMeal[], weekName: string) => ReactNode;
  onSearch: (search: { week: string; day?: string; plan?: true }) => void;
}) {
  const { meals, plannedMeals, plan, ...commands } = useMeals();
  const [openId, setOpenId] = useState<string | null>(null);
  const today = todayOnDevice();
  const open = plannedMeals.find((planned) => planned.id === openId) ?? null;
  const [starterOn, setStarterOn] = useState<string | null>(null);
  const board = weekBoard(week, today, { meals, plannedMeals }, starterOn);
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
              <p aria-live="polite" className="sr-only">
                {board.label}
              </p>
              <WeekButton label="Week after" disabled={!board.canGoOn} onClick={() => goToWeek(1)}>
                <CaretRightIcon weight="bold" className="size-5" />
              </WeekButton>
            </nav>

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
        sendLists={sendLists}
        commands={commands}
        onClose={() => setOpenId(null)}
      />
    </>
  );
}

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
