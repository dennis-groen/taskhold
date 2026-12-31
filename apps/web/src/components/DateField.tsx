import { useState, type ComponentProps } from "react";
import { cn } from "cn";

import { CalendarBlankIcon } from "@/components/icons.ts";
import { Input } from "@/components/ui/input";
import { pickedDate } from "@taskhold/core/lib/dates.ts";

export function DateField({
  value,
  today,
  onChange,
  className,
  ...props
}: Omit<ComponentProps<typeof Input>, "type" | "value" | "onChange" | "onBlur" | "className"> & {
  value: string | null;
  today: string;
  onChange: (date: string | null) => void;
  className?: string;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <span className={cn("relative block min-w-0", className)}>
      <Input
        type="date"
        value={typed ?? value ?? ""}
        onChange={(event) => {
          const date = event.target.value;
          setTyped(date);
          if (date ? date >= "1000" : !props.required) onChange(date || null);
        }}
        onBlur={() => setTyped(null)}
        className="peer relative h-12 appearance-none rounded-xl pr-3 pl-10 text-base tabular-nums md:text-base [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:size-full [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-date-and-time-value]:opacity-0 [&::-webkit-datetime-edit]:opacity-0 pointer-fine:focus:[&::-webkit-datetime-edit]:opacity-100"
        {...props}
      />
      <CalendarBlankIcon
        aria-hidden
        weight="bold"
        className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-y-0 right-3 left-10 flex items-center text-base whitespace-nowrap pointer-fine:peer-focus:invisible",
          value === null && "text-muted-foreground",
        )}
      >
        {value ? pickedDate(value, today) : "Pick a day"}
      </span>
    </span>
  );
}
