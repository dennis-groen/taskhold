import { Button } from "@/components/ui/button";
import { shortDate } from "@/lib/dates.ts";

import { fixedDayChoices } from "../chore-dates.ts";
import type { FixedRepeatInput } from "../chores.api.ts";
import { m } from "@/paraglide/messages.js";

/**
 * The next few days a fixed chore could be due, to pick its next due date from. Picking one also
 * picks which weeks "every other week" falls in. A due date that was put off off its days stays
 * on offer, so it isn't moved by accident.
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
  // Enough to cover every week of the rhythm, so each one can be the first
  const count = rule.unit === "week" ? Math.min(Math.max(3, rule.days.length * rule.every), 8) : 3;
  const choices = fixedDayChoices(rule, today, count);
  const shown = value && !choices.includes(value) ? [value, ...choices] : choices;

  return (
    <fieldset className="flex flex-wrap gap-2">
      <legend className="sr-only">{m.chores_next_due_label()}</legend>
      {shown.map((day) => (
        <Button
          key={day}
          type="button"
          variant="chip"
          aria-pressed={day === value}
          onClick={() => onChange(day)}
        >
          {day === today ? m.chores_today() : shortDate(day)}
        </Button>
      ))}
    </fieldset>
  );
}
