import type { ComponentProps } from "react";
import { cn } from "cn";

import { CalendarBlankIcon } from "@/components/icons.ts";
import { Input } from "@/components/ui/input";
import { pickedDate } from "@/lib/dates.ts";

/**
 * A date, picked with the device's own picker and shown the way the rest of the app writes dates
 * ("Tue 29 Dec"), where the browser would write 12/29/2026 or 29/12/2026. The real input lies over
 * those words with its own text hidden, so it takes the taps, the focus and the label. With a mouse
 * and keyboard its day, month and year show while it has focus, as that's where they're typed.
 */
export function DateField({
  value,
  today,
  onChange,
  className,
  ...props
}: Omit<ComponentProps<typeof Input>, "type" | "value" | "onChange" | "className"> & {
  /** "YYYY-MM-DD", or null while there's none */
  value: string | null;
  today: string;
  onChange: (date: string | null) => void;
  className?: string;
}) {
  return (
    <span className={cn("relative block min-w-0", className)}>
      <Input
        type="date"
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value || null)}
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
