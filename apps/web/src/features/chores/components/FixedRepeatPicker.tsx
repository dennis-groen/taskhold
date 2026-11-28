import { useId } from "react";

import { Choices } from "@/components/layout/AddSheet.tsx";
import { Button } from "@/components/ui/button";

import { LAST_DAY } from "@taskhold/api/chore-schedule";

import { monthDayName, monthlyAround, weekdayName, weeklyAround } from "../chore-dates.ts";
import type { FixedRepeatInput } from "../chores.api.ts";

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
const EVERY_WEEKS = [1, 2, 3, 4];
const MONTH_DAYS = [...Array.from({ length: 28 }, (_, index) => index + 1), LAST_DAY];

/**
 * Which calendar days a fixed chore falls on: weekdays every week or every few weeks, or one day
 * of the month. `around` is the date a new rule starts from: its weekday, or its day of the month.
 */
export function FixedRepeatPicker({
  rule,
  around,
  onChange,
}: {
  rule: FixedRepeatInput;
  around: string;
  onChange: (rule: FixedRepeatInput) => void;
}) {
  const dayId = useId();

  function pickUnit(unit: FixedRepeatInput["unit"]) {
    if (unit === rule.unit) return;
    onChange(unit === "month" ? monthlyAround(around) : weeklyAround(around));
  }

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
        onChange={pickUnit}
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
          <Choices
            label="Every"
            value={String(rule.every)}
            options={EVERY_WEEKS.map((every) => ({
              value: String(every),
              label: every === 1 ? "Every week" : every === 2 ? "Every other" : `Every ${every}`,
            }))}
            onChange={(every) => onChange({ ...rule, every: Number(every) })}
          />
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
