import { CalendarBlankIcon } from "@/components/icons.ts";
import { SHEET_BODY, SheetContent, SheetEyebrow } from "@/components/layout/Sheet.tsx";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { cn } from "cn";

import type { PlannedMeal } from "../meals.api.ts";

const DAY =
  "relative h-auto flex-col items-center gap-0 rounded-xl px-0 py-1.5 text-[0.8125rem] leading-tight";

/** Moves a planned lunch to another day of its week, stacked on its sheet */
export function MoveSheet({
  open,
  onOpenChange,
  planned,
  mealName,
  weekDays,
  plannedOn,
  onMove,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  planned: PlannedMeal;
  mealName: string;
  /** The days of the planned meal's week */
  weekDays: string[];
  /** The name of the meal planned on a day, if any */
  plannedOn: (day: string) => string | undefined;
  onMove: (day: string) => void;
}) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetEyebrow icon={CalendarBlankIcon} back>
          {mealName}
        </SheetEyebrow>
        <div className={cn("overflow-y-auto", SHEET_BODY, "pt-1")}>
          <DrawerTitle className="font-heading text-2xl">Move to which day?</DrawerTitle>
          <DrawerDescription className="mt-1 mb-4 text-sm text-muted-foreground">
            Days with a dot have a meal. Moving there swaps the two.
          </DrawerDescription>
          <div className="grid grid-cols-7 gap-1">
            {weekDays.map((date) => {
              const here = date === planned.day;
              const other = here ? undefined : plannedOn(date);
              const day = Temporal.PlainDate.from(date);
              const weekdayAndDate = (
                <>
                  <span>
                    {day.toLocaleString("en-GB", { weekday: "short" })}
                    <span className="sr-only"> </span>
                  </span>
                  <span className="text-[0.9375rem] font-[750] tabular-nums">{day.day}</span>
                </>
              );
              // Where it is now: marked, and nothing to tap
              if (here) {
                return (
                  <span
                    key={date}
                    className={cn(
                      DAY,
                      "flex border border-primary/30 bg-primary-soft font-semibold text-primary-soft-foreground",
                    )}
                  >
                    {weekdayAndDate}
                    <span className="sr-only">, planned here</span>
                  </span>
                );
              }
              return (
                <Button key={date} variant="chip" className={DAY} onClick={() => onMove(date)}>
                  {/* Read as "Move to Mon 30, swapping with Lasagne": the name holds what shows */}
                  <span className="sr-only">Move to </span>
                  {weekdayAndDate}
                  {other && <span className="sr-only">, swapping with {other}</span>}
                  <span
                    aria-hidden
                    className={cn(
                      "mt-0.5 size-1.5 rounded-full",
                      other ? "bg-area-fg" : "bg-transparent",
                    )}
                  />
                </Button>
              );
            })}
          </div>
        </div>
      </SheetContent>
    </Drawer>
  );
}
