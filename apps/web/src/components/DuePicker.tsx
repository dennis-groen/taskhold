import { useId } from "react";

import { DateField } from "@/components/DateField.tsx";
import { Choices } from "@/components/layout/AddSheet.tsx";

/**
 * When something is due: Today, Tomorrow or (when it can go without) No date in one tap, or any
 * other day from the device's picker. The same for chores and to-dos, adding and changing.
 */
export function DuePicker({
  value,
  today,
  optional,
  onChange,
  onChosen,
}: {
  value: string | null;
  today: string;
  /** Whether it can have no date */
  optional: boolean;
  onChange: (dueOn: string | null) => void;
  /** After one of the taps, which are the whole answer; picking a date can go on */
  onChosen?: () => void;
}) {
  const dateId = useId();
  const tomorrow = Temporal.PlainDate.from(today).add({ days: 1 }).toString();
  const days = { today, tomorrow, none: null };
  return (
    <div className="flex flex-col gap-3">
      <Choices
        label="Due"
        value={
          value === null
            ? "none"
            : value === today
              ? "today"
              : value === tomorrow
                ? "tomorrow"
                : "other"
        }
        options={[
          { value: "today", label: "Today" },
          { value: "tomorrow", label: "Tomorrow" },
          ...(optional ? [{ value: "none" as const, label: "No date" }] : []),
        ]}
        onChange={(choice) => {
          if (choice === "other") return;
          onChange(days[choice]);
          onChosen?.();
        }}
      />
      <div className="flex items-center gap-3 text-sm font-[650] text-muted-foreground">
        <label htmlFor={dateId}>Or on</label>
        <DateField
          id={dateId}
          name="due"
          value={value}
          today={today}
          required={!optional}
          onChange={onChange}
          className="flex-1 font-normal text-foreground"
        />
      </div>
    </div>
  );
}
