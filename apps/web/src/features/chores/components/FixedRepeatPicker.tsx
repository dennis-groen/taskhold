import { useId } from "react";

import { Choices } from "@/components/layout/AddSheet.tsx";
import { Button } from "@/components/ui/button";

import { LAST_DAY } from "@taskhold/api/chore-schedule";

import { monthDayName, weekdayName } from "../chore-dates.ts";
import type { FixedRepeatInput } from "../chores.api.ts";
import { EveryStepper } from "./EveryStepper.tsx";

/** Monday first, as ISO numbers them */
const ISO_WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];
const WEEKDAY_NAMES = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
/** The most weeks apart: past a month, a day of the month says it better */
const MAX_WEEKS = 4;
const MONTH_DAYS = [...Array.from({ length: 28 }, (_, index) => index + 1), LAST_DAY];

/**
 * Which calendar days a fixed chore falls on: weekdays every week or every few weeks, or one day
 * of the month.
 */
export function FixedRepeatPicker({
  rule,
  onChange,
  onUnit,
}: {
  rule: FixedRepeatInput;
  onChange: (rule: FixedRepeatInput) => void;
  /** Weekdays or a day of the month: which one it starts on is repeat-and-due.ts's to say */
  onUnit: (unit: FixedRepeatInput["unit"]) => void;
}) {
  const dayId = useId();

  function toggleWeekday(day: number) {
    if (rule.unit !== "week") return;
    const days = rule.days.includes(day)
      ? rule.days.filter((picked) => picked !== day)
      : [...rule.days, day].toSorted((a, b) => a - b);
    // At least one day: the last one can't be switched off
    if (days.length > 0) onChange({ ...rule, days });
  }

  return (
    <div className="flex flex-col gap-3">
      <Choices
        label="How often"
        value={rule.unit}
        options={[
          { value: "week", label: "Weekly" },
          { value: "month", label: "Monthly" },
        ]}
        onChange={onUnit}
      />
      {rule.unit === "week" ? (
        <>
          <fieldset className="grid grid-cols-7 gap-1">
            <legend className="sr-only">On</legend>
            {ISO_WEEKDAYS.map((day) => (
              <Button
                key={day}
                type="button"
                variant="chip"
                aria-pressed={rule.days.includes(day)}
                aria-label={WEEKDAY_NAMES[day - 1]}
                onClick={() => toggleWeekday(day)}
                className="px-0"
              >
                {weekdayName(day).slice(0, 2)}
              </Button>
            ))}
          </fieldset>
          <div className="flex items-center gap-3 text-sm font-[650] text-muted-foreground">
            Every
            <EveryStepper
              value={rule.every}
              max={MAX_WEEKS}
              label="Every how many weeks"
              onChange={(every) => onChange({ ...rule, every })}
            />
            {rule.every === 1 ? "week" : "weeks"}
          </div>
        </>
      ) : (
        <label
          htmlFor={dayId}
          className="flex items-center gap-3 text-sm font-[650] text-muted-foreground"
        >
          On the
          <select
            id={dayId}
            value={String(rule.days[0])}
            onChange={(event) => onChange({ ...rule, days: [Number(event.target.value)] })}
            className="h-11 flex-1 rounded-xl bg-muted px-3 text-base text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/80"
          >
            {MONTH_DAYS.map((day) => (
              <option key={day} value={day}>
                {monthDayName(day)}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
