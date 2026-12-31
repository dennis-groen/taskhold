import { Button } from "@/components/ui/button";
import { shortDate } from "@taskhold/core/lib/dates.ts";
import { fixedDayChoices, type FixedRepeatInput } from "@taskhold/core/lib/repeat-rules.ts";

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
