import { CaretDownIcon } from "@/components/icons.ts";
import { Choices } from "@/components/layout/AddSheet.tsx";
import { Button } from "@/components/ui/button";
import { EveryStepper } from "@/components/EveryStepper.tsx";
import { monthlyOn, type MonthlyOn } from "@/lib/repeat-and-due.ts";
import {
  MONTH_WEEKS,
  monthDayName,
  monthWeekName,
  weekdayName,
  type FixedRepeatInput,
} from "@/lib/repeat-rules.ts";
import { LAST_DAY } from "@taskhold/api/chore-schedule";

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
/** The most months apart: once a year, as the API takes */
const MAX_MONTHS = 12;
const MONTH_DAYS = [...Array.from({ length: 28 }, (_, index) => index + 1), LAST_DAY];

/**
 * Which calendar days a rule on set days falls on: weekdays every week or every few weeks, or a date
 * or weekday of the month, every month or every few months.
 */
export function FixedRepeatPicker({
  rule,
  onChange,
  onUnit,
  onMonthlyOn,
}: {
  rule: FixedRepeatInput;
  onChange: (rule: FixedRepeatInput) => void;
  /** Weekdays or a day of the month: which one it starts on is repeat-and-due.ts's to say */
  onUnit: (unit: FixedRepeatInput["unit"]) => void;
  /** A date or a weekday of the month: the same */
  onMonthlyOn: (on: MonthlyOn) => void;
}) {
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
      ) : (
        <>
          <Choices
            label="Which day"
            value={monthlyOn(rule)}
            options={[
              { value: "date", label: "On a date" },
              { value: "weekday", label: "On a weekday" },
            ]}
            onChange={onMonthlyOn}
          />
          <MonthDay rule={rule} onChange={onChange} />
        </>
      )}
      <div className="flex items-center gap-2 text-sm font-[650] text-muted-foreground">
        <span className="w-12 shrink-0">Every</span>
        <EveryStepper
          value={rule.every}
          max={rule.unit === "week" ? MAX_WEEKS : MAX_MONTHS}
          unit={rule.unit}
          onChange={(every) => onChange({ ...rule, every })}
        />
        <span className="ml-1">{rule.every === 1 ? rule.unit : `${rule.unit}s`}</span>
      </div>
    </div>
  );
}

/** "On the [1st]", or "On the [first] [Monday]" */
function MonthDay({
  rule,
  onChange,
}: {
  rule: Extract<FixedRepeatInput, { unit: "month" }>;
  onChange: (rule: FixedRepeatInput) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm font-[650] text-muted-foreground">
      <span className="w-12 shrink-0">On the</span>
      {"days" in rule ? (
        <PickOne
          label="Day of the month"
          value={rule.days[0]}
          options={MONTH_DAYS}
          name={monthDayName}
          onChange={(day) => onChange({ ...rule, days: [day] })}
        />
      ) : (
        <>
          <PickOne
            label="Which one in the month"
            value={rule.week}
            options={MONTH_WEEKS}
            name={monthWeekName}
            onChange={(week) => onChange({ ...rule, week })}
          />
          <PickOne
            label="Weekday"
            value={rule.weekday}
            options={ISO_WEEKDAYS}
            name={(day) => WEEKDAY_NAMES[day - 1] ?? ""}
            onChange={(weekday) => onChange({ ...rule, weekday })}
          />
        </>
      )}
    </div>
  );
}

/** The device's own picker, for a list too long for chips */
function PickOne<T extends number>({
  label,
  value,
  options,
  name,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  name: (option: T) => string;
  onChange: (value: T) => void;
}) {
  return (
    <span className="relative min-w-[6.5rem] flex-1 last:min-w-[8.25rem]">
      <select
        aria-label={label}
        value={String(value)}
        onChange={(event) => {
          const picked = options.find((option) => String(option) === event.target.value);
          if (picked !== undefined) onChange(picked);
        }}
        className="h-12 w-full appearance-none truncate rounded-[14px] bg-muted pr-9 pl-3.5 text-base text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/80"
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {name(option)}
          </option>
        ))}
      </select>
      <CaretDownIcon
        aria-hidden
        weight="bold"
        className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </span>
  );
}
