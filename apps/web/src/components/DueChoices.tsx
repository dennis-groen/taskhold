import { DuePicker } from "@/components/DuePicker.tsx";
import { FixedDayChoices } from "@/components/FixedDayChoices.tsx";
import { pickDue, type RepeatDraft } from "@/lib/repeat-and-due.ts";

/**
 * When something that may repeat is due: one of its own days for a rule on set days, any day
 * otherwise. Only what's done once can go without a date.
 */
export function DueChoices({
  when,
  today,
  onChange,
  onChosen,
}: {
  when: RepeatDraft;
  today: string;
  onChange: (when: RepeatDraft) => void;
  /** After a tap that's the whole answer; picking a date can go on */
  onChosen: () => void;
}) {
  const { repeat, dueOn } = when;
  const pick = (day: string | null) => onChange(pickDue(when, day, today));
  if (repeat?.kind === "fixed") {
    return (
      <FixedDayChoices
        rule={repeat}
        value={dueOn}
        today={today}
        onChange={(day) => {
          pick(day);
          onChosen();
        }}
      />
    );
  }
  return (
    <DuePicker
      value={dueOn}
      today={today}
      optional={repeat === null}
      onChange={pick}
      onChosen={onChosen}
    />
  );
}
