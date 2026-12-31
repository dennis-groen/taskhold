import { BellIcon } from "@/components/icons.ts";

import type { ReminderPreview } from "@taskhold/core/features/reminders/reminder-preview.ts";

export function ReminderSample({
  time,
  preview,
}: {
  time: string;
  preview: ReminderPreview | null;
}) {
  return (
    <div className="flex gap-3 rounded-[20px] bg-muted p-3.5">
      <span
        aria-hidden
        className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-card shadow-card"
      >
        <BellIcon weight="fill" className="size-5 text-area-fg" />
      </span>
      <span className="min-w-0 flex-1 text-sm">
        <span className="flex items-baseline justify-between gap-2">
          <b className="font-[700]">{preview?.title ?? "2 due today"}</b>
          <span className="text-xs text-muted-foreground tabular-nums">{time}</span>
        </span>
        <span className="block text-pretty text-muted-foreground">
          {preview?.body ?? "Your chores and to-dos that are due, by name"}
        </span>
      </span>
    </div>
  );
}
