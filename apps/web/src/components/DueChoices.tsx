import { DuePicker } from "@/components/DuePicker.tsx";
import { FixedDayChoices } from "@/components/FixedDayChoices.tsx";
import { pickDue, type RepeatDraft } from "@taskhold/core/lib/repeat-and-due.ts";

export function DueChoices({
  when,
  today,
  onChange,
  onChosen,
}: {
  when: RepeatDraft;
  today: string;
  onChange: (when: RepeatDraft) => void;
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
