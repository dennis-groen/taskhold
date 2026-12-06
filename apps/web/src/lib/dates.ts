import { m } from "@/paraglide/messages.js";
// Calendar-day helpers shared by features that have due dates. Dates arrive from the API as
// "YYYY-MM-DD" strings and are worked on as Temporal.PlainDates: no time or time zone.
// "Today" is the date on this device, which is what the API expects too.

/** Today's date on this device */
export function today(): string {
  return Temporal.Now.plainDateISO().toString();
}

/** Whole days from `from` to `to`: negative when `to` is earlier */
export function daysBetween(from: string, to: string): number {
  return Temporal.PlainDate.from(from).until(Temporal.PlainDate.from(to), { largestUnit: "days" })
    .days;
}

/** "Friday" within the next week, "Nov 14" further out */
export function formatDate(date: string, from: string): string {
  const days = daysBetween(from, date);
  return Temporal.PlainDate.from(date).toLocaleString(
    "en",
    days > 0 && days < 7 ? { weekday: "long" } : { day: "numeric", month: "short" },
  );
}

export type DueGroup = "overdue" | "today" | "week" | "later" | "anytime";

export const DUE_GROUPS: { group: DueGroup; label: string }[] = [
  { group: "overdue", label: m.due_group_overdue() },
  { group: "today", label: m.due_group_today() },
  { group: "week", label: m.due_group_week() },
  { group: "later", label: m.due_group_later() },
  { group: "anytime", label: m.due_group_anytime() },
];

export function dueGroup(dueOn: string | null, on: string): DueGroup {
  if (!dueOn) return "anytime";
  const days = daysBetween(on, dueOn);
  if (days < 0) return "overdue";
  if (days === 0) return "today";
  return days < 7 ? "week" : "later";
}

/** "Due today", "2 days overdue", "Due Friday", "Due Nov 14" */
export function dueLabel(dueOn: string, on: string): string {
  const days = daysBetween(on, dueOn);
  if (days < 0) return m.due_overdue({ count: -days });
  if (days === 0) return m.due_today();
  if (days === 1) return m.due_tomorrow();
  return m.due_on({ date: formatDate(dueOn, on) });
}

/** "today", "yesterday", "3 days ago", "Oct 14" */
export function pastDateLabel(date: string, on: string): string {
  const days = daysBetween(date, on);
  if (days <= 0) return m.past_today();
  if (days === 1) return m.past_yesterday();
  if (days < 7) return m.past_days_ago({ count: days });
  return Temporal.PlainDate.from(date).toLocaleString("en", { day: "numeric", month: "short" });
}

/** "Sat 21 Nov": a date with its weekday, as rows show it */
export function shortDate(date: string): string {
  return Temporal.PlainDate.from(date).toLocaleString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

/**
 * When something is due, said as briefly as a row allows: "Yesterday" or "3 days late" when it's
 * late, nothing for today (its group says so), "Tomorrow", then "Sat 21 Nov"
 */
export function rowDueLabel(dueOn: string, on: string): string | null {
  const days = daysBetween(on, dueOn);
  if (days === -1) return m.row_due_yesterday();
  if (days < 0) return m.row_due_late({ count: -days });
  if (days === 0) return null;
  if (days === 1) return m.row_due_tomorrow();
  return shortDate(dueOn);
}

/** The day an instant fell on, on this device: "2026-11-14" */
export function localDate(instant: string): string {
  return Temporal.Instant.from(instant)
    .toZonedDateTimeISO(Temporal.Now.timeZoneId())
    .toPlainDate()
    .toString();
}

/**
 * When something past happened, to follow a verb ("added it on Tuesday"): "today", "yesterday",
 * "on Tuesday" within the week, "on 14 Nov" before that, "on 14 Nov 2025" in an earlier year
 */
export function pastDayPhrase(date: string, on: string): string {
  const days = daysBetween(date, on);
  if (days <= 0) return m.past_today();
  if (days === 1) return m.past_yesterday();
  const day = Temporal.PlainDate.from(date);
  return m.past_on_day({
    day:
      days < 7
        ? day.toLocaleString("en", { weekday: "long" })
        : day.toLocaleString("en-GB", {
            day: "numeric",
            month: "short",
            year: day.year === Temporal.PlainDate.from(on).year ? undefined : "numeric",
          }),
  });
}
