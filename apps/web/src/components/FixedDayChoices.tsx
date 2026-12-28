import { Button } from "@/components/ui/button";
import { shortDate } from "@/lib/dates.ts";
import { fixedDayChoices, type FixedRepeatInput } from "@/lib/repeat-rules.ts";

/**
 * The next few days a rule on set days could be due, to pick its next due date from. Picking one
 * also picks which weeks "every other week" falls in, or which months "every 3 months" does, and
 * says so. A due date that was put off off its days stays on offer, so it isn't moved by accident.
 */
export function FixedDayChoices({
  rule,
  value,
  today,
  onChange,
}: {
  rule: FixedRepeatInput;
  value: string | null;
  today: string;
  onChange: (dueOn: string) => void;
}) {
  // Enough to cover every week or month of the rhythm, so each one can be the first
  const count =
    rule.unit === "week"
      ? Math.min(Math.max(3, rule.days.length * rule.every), 8)
      : Math.max(3, rule.every);
  const choices = fixedDayChoices(rule, today, count);
  const shown = value && !choices.includes(value) ? [value, ...choices] : choices;

  return (
    <fieldset>
      <legend className="sr-only">Next due</legend>
      <div className="flex flex-wrap gap-2">
        {shown.map((day) => (
          <Button
            key={day}
            type="button"
            variant="chip"
            aria-pressed={day === value}
            onClick={() => onChange(day)}
          >
            {day === today ? "Today" : shortDate(day)}
          </Button>
        ))}
      </div>
      {rule.every > 1 && (
        <p className="mt-3 text-sm text-muted-foreground">
          Then every {rule.every} {rule.unit}s from there.
        </p>
      )}
    </fieldset>
  );
}
