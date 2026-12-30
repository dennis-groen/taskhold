import { useId } from "react";

import { DateField } from "@/components/DateField.tsx";
import { Choices } from "@/components/layout/AddSheet.tsx";

export function DuePicker({
  value,
  today,
  optional,
  onChange,
  onChosen,
}: {
  value: string | null;
  today: string;
  optional: boolean;
  onChange: (dueOn: string | null) => void;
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
