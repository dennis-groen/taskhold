import { useRef, useState } from "react";

import { ForkKnifeIcon } from "@/components/icons.ts";
import { SHEET_BODY, SheetContent, SheetEyebrow } from "@/components/layout/Sheet.tsx";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { shortDate } from "@/lib/dates.ts";

import { usePlanning } from "../meals.hooks.ts";
import { planLabel, weekOf } from "../meal-week.ts";
import { m } from "@/paraglide/messages.js";

/** Most Cook again chips shown at once */
const MAX_CHIPS = 8;

/**
 * Plans one day's lunch: Cook again chips for meals cooked before, and a field for any name.
 * Opened by an empty day on the page and by the dock's field.
 */
export function PlanSheet({
  day: dayNow,
  today,
  open,
  onOpenChange,
  onPlanned,
}: {
  day: string;
  today: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** With the planned meal's id, so the page can open it for its cook and ingredients */
  onPlanned: (plannedMealId: string) => void;
}) {
  const [typed, setTyped] = useState("");
  // The day it opened for, kept while it slides away (the page then picks the next day to plan)
  const [day, setDay] = useState(dayNow);
  if (open && dayNow !== day) setDay(dayNow);
  const nameRef = useRef<HTMLInputElement>(null);
  // What's planned this week rests, whichever week is on screen
  const { suggestions, replacing, plan } = usePlanning({ typed, day, today, week: weekOf(today) });
  const shown = suggestions.slice(0, MAX_CHIPS);

  function planWith(name: string) {
    const plannedId = plan(day, name);
    if (!plannedId) return;
    onOpenChange(false);
    onPlanned(plannedId);
  }

  return (
    <Drawer
      open={open}
      onOpenChange={(next) => {
        if (next) setTyped("");
        onOpenChange(next);
      }}
    >
      {/* With Cook again to tap, the keyboard would only push the chips away */}
      <SheetContent initialFocus={shown.length > 0 ? undefined : nameRef}>
        <SheetEyebrow icon={ForkKnifeIcon}>
          {m.meals_eyebrow({ day: day === today ? m.meals_today() : shortDate(day) })}
        </SheetEyebrow>
        <div className={SHEET_BODY}>
          <DrawerTitle className="sr-only">{planLabel(day, today, replacing !== null)}</DrawerTitle>
          <DrawerDescription
            className={replacing ? "mb-3 text-sm text-muted-foreground" : "sr-only"}
          >
            {replacing ? m.meals_replacing({ name: replacing }) : m.meals_pick_or_write()}
          </DrawerDescription>
          {shown.length > 0 ? (
            <fieldset className="mb-3">
              <legend className="mb-2 text-sm font-[750]">{m.meals_cook_again()}</legend>
              <div className="flex flex-wrap gap-2">
                {shown.map((meal) => (
                  <Button key={meal.id} variant="chip" onClick={() => planWith(meal.name)}>
                    {meal.name}
                  </Button>
                ))}
              </div>
              {suggestions.length > shown.length && (
                <p className="mt-2 text-[0.8125rem] text-muted-foreground">
                  {m.meals_type_to_find()}
                </p>
              )}
            </fieldset>
          ) : (
            !typed && (
              <p className="mb-3 text-[0.8125rem] text-muted-foreground">
                {m.meals_cook_again_hint()}
              </p>
            )
          )}
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              planWith(typed);
            }}
            className="flex gap-2"
          >
            <Input
              ref={nameRef}
              aria-label={m.meals_meal_label()}
              placeholder={shown.length > 0 ? m.meals_or_write_new() : m.meals_write_meal()}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              maxLength={60}
              autoComplete="off"
              enterKeyHint="done"
              className="h-12 min-w-0 flex-1 rounded-xl px-4 text-base md:text-base"
            />
            <Button type="submit" size="xl" disabled={!typed.trim()}>
              {m.meals_plan()}
            </Button>
          </form>
        </div>
      </SheetContent>
    </Drawer>
  );
}
