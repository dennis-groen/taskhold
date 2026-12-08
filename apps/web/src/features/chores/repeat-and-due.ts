// A chore's repeat rule and its due date change together (GLOSSARY.md: a repeating chore always
// has a due date, and a fixed chore is due on one of its fixed days). Both chore forms, the add
// sheet and the edit sheet, change them through here and keep only their own presentation.
import { fixedDueOn, weeklyAround } from "./chore-dates.ts";
import type { FixedRepeatInput, RepeatInput } from "./chores.api.ts";

/** A chore's repeat rule and due date, which change together. `dueOn: null` is "no date". */
export type RepeatAndDue = { repeat: RepeatInput | null; dueOn: string | null };

/**
 * The rule the person picked (null for once), with the due date it takes:
 * - switching to fixed starts on the rule's first fixed day from today, whatever date was there;
 * - changing a fixed rule keeps the due date while it's one of the new rule's days and not past,
 *   otherwise it moves to the first of them;
 * - a rolling rule keeps the due date, or starts today when there was none;
 * - once keeps the due date.
 */
export function chooseRepeat(
  current: RepeatAndDue,
  next: RepeatInput | null,
  today: string,
): RepeatAndDue {
  if (next === null) return { repeat: null, dueOn: current.dueOn };
  if (next.kind === "fixed") {
    const wasFixed = current.repeat?.kind === "fixed";
    return { repeat: next, dueOn: fixedDueOn(next, wasFixed ? current.dueOn : null, today) };
  }
  return { repeat: next, dueOn: current.dueOn ?? today };
}

/**
 * The fixed rule switching to "On set days" starts with: the remembered one, else weekly on the
 * due date's weekday (or today's)
 */
export function fixedRuleFor(
  current: RepeatAndDue,
  today: string,
  remembered?: FixedRepeatInput,
): FixedRepeatInput {
  return remembered ?? weeklyAround(current.dueOn ?? today);
}

/**
 * Why it can't be saved yet, or null: "due" when repeating without a date, "every" when a rolling
 * rule's every isn't a whole number of at least 1
 */
export function problemWith({ repeat, dueOn }: RepeatAndDue): "due" | "every" | null {
  if (repeat && !dueOn) return "due";
  if (repeat && repeat.kind !== "fixed" && !(Number.isInteger(repeat.every) && repeat.every >= 1)) {
    return "every";
  }
  return null;
}
