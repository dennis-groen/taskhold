import { useSearch } from "@tanstack/react-router";
import { useRef, useState } from "react";

import { ForkKnifeIcon } from "@/components/icons.ts";
import { JotButton } from "@/components/JotButton.tsx";
import { SHEET_BODY, SheetContent, SheetEyebrow } from "@/components/layout/Sheet.tsx";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { today as todayOnDevice } from "@/lib/dates.ts";

import { usePlanning } from "../meals.hooks.ts";
import { shownWeek, weekOf } from "../meal-week.ts";

/** Most Cook again chips shown at once */
const MAX_CHIPS = 8;

/**
 * The dock's add field on Meals: plans the day picked on the page (today at first). Tapping it
 * opens a field with Cook again chips; a chip, or a typed name, plans the day.
 */
export function MealDock() {
  const today = todayOnDevice();
  // Not strict: the dock shows from what the shell matches, which can run ahead of (or behind) the
  // page while moving between areas
  const { week, day: pickedDay } = useSearch({ strict: false });
  const { day } = shownWeek({ week, day: pickedDay }, today);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  // What's planned this week rests, whichever week is on screen
  const { suggestions, plan } = usePlanning({ typed, today, week: weekOf(today) });
  const dayName =
    day === today
      ? "today"
      : Temporal.PlainDate.from(day).toLocaleString("en", { weekday: "long" });

  function planWith(name: string) {
    plan(day, name);
    setOpen(false);
  }

  return (
    <>
      <JotButton
        label={day === today ? "Plan today's lunch" : `Plan ${dayName}'s lunch`}
        onClick={() => {
          setTyped("");
          setOpen(true);
        }}
      />
      <Drawer open={open} onOpenChange={setOpen}>
        <SheetContent initialFocus={nameRef}>
          <SheetEyebrow icon={ForkKnifeIcon}>Lunch · {dayName}</SheetEyebrow>
          <div className={SHEET_BODY}>
            <DrawerTitle className="sr-only">Plan {dayName}'s lunch</DrawerTitle>
            <DrawerDescription className="sr-only">
              Pick a meal you've had, or write a new one.
            </DrawerDescription>
            {suggestions.length > 0 && (
              <fieldset className="mb-3">
                <legend className="mb-2 text-sm font-[750]">Cook again</legend>
                <div className="flex flex-wrap gap-2">
                  {suggestions.slice(0, MAX_CHIPS).map((meal) => (
                    <Button key={meal.id} variant="chip" onClick={() => planWith(meal.name)}>
                      {meal.name}
                    </Button>
                  ))}
                </div>
              </fieldset>
            )}
            <form
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                if (typed.trim()) planWith(typed);
              }}
              className="flex gap-2"
            >
              <Input
                ref={nameRef}
                aria-label="Meal"
                placeholder="Lasagne"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                maxLength={60}
                autoComplete="off"
                enterKeyHint="done"
                className="h-12 min-w-0 flex-1 rounded-xl px-4 text-base md:text-base"
              />
              <Button type="submit" size="xl" disabled={!typed.trim()}>
                Plan
              </Button>
            </form>
          </div>
        </SheetContent>
      </Drawer>
    </>
  );
}
