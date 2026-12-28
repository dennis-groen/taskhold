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

export type DueGroup = "overdue" | "today" | "week" | "later" | "anytime";

export function dueGroup(dueOn: string | null, on: string): DueGroup {
  if (!dueOn) return "anytime";
  const days = daysBetween(on, dueOn);
  if (days < 0) return "overdue";
  if (days === 0) return "today";
  return days < 7 ? "week" : "later";
}

/**
 * The count beside a group's heading. For what's due it's what's left, so a row ticked and held in
 * place for a moment isn't counted, as it isn't in the page's header; `late` while any are overdue.
 */
export function groupCount(
  group: string,
  rows: readonly { done: boolean }[],
): { count: number | string; late: boolean } {
  if (group !== "overdue" && group !== "today") return { count: rows.length, late: false };
  const left = rows.filter((row) => !row.done).length;
  if (left === 0) return { count: "All done", late: false };
  return group === "today" ? { count: `${left} left`, late: false } : { count: left, late: true };
}

/** "today", "yesterday", "3 days ago", "Wed 14 Oct" */
export function pastDateLabel(date: string, on: string): string {
  const days = daysBetween(date, on);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return shortDate(date);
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
 * A picked date as its field shows it: "Tue 29 Dec", with the year once the same day and month could
 * mean another one ("Wed 1 Dec 2027")
 */
export function pickedDate(date: string, on: string): string {
  const far = Math.abs(daysBetween(on, date)) > FAR_OFF_DAYS;
  return far ? `${shortDate(date)} ${Temporal.PlainDate.from(date).year}` : shortDate(date);
}

/** About eleven months: past this, a day and month alone could be last year's or next year's */
const FAR_OFF_DAYS = 330;

/**
 * When something is due, said as briefly as a row allows: "Yesterday" or "3 days late" when it's
 * late, nothing for today (its group says so), "Tomorrow", then "Sat 21 Nov"
 */
export function rowDueLabel(dueOn: string, on: string): string | null {
  const days = daysBetween(on, dueOn);
  if (days === -1) return "Yesterday";
  if (days < 0) return `${-days} days late`;
  if (days === 0) return null;
  if (days === 1) return "Tomorrow";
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
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  const day = Temporal.PlainDate.from(date);
  return days < 7
    ? `on ${day.toLocaleString("en", { weekday: "long" })}`
    : `on ${day.toLocaleString("en-GB", {
        day: "numeric",
        month: "short",
        year: day.year === Temporal.PlainDate.from(on).year ? undefined : "numeric",
      })}`;
}

/** "tomorrow", "today", or "on Mon 22 Dec": a due label as it reads after a verb */
export function onDay(label: string): string {
  const mid = midSentence(label);
  return mid === label ? `on ${label}` : mid;
}

/** "Tomorrow" becomes "tomorrow" inside a sentence; a date like "Sat 5 Dec" keeps its capitals */
export function midSentence(label: string): string {
  return /^(Today|Tomorrow|Yesterday)$/.test(label) ? label.toLowerCase() : label;
}

/** "Next due tomorrow, Fri 20 Nov", or "Next due Sat 21 Nov" when the day says it all */
export function nextDue(dueOn: string, on: string): string {
  const when = rowDueLabel(dueOn, on);
  return when && when !== shortDate(dueOn)
    ? `Next due ${when.toLowerCase()}, ${shortDate(dueOn)}`
    : `Next due ${shortDate(dueOn)}`;
}

/** "08:14" */
export function timeLabel(at: Temporal.Instant, timeZone: string): string {
  return at
    .toZonedDateTimeISO(timeZone)
    .toLocaleString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

/**
 * When something was done, on `day`, as it reads on the date in `at`: "Today, 08:14", "Yesterday,
 * 19:02", "Sat 14 Nov, 10:30"
 */
export function momentLabel(
  made: Temporal.Instant,
  day: string,
  at: { today: string; timeZone: string },
): string {
  const days = daysBetween(day, at.today);
  const date = days <= 0 ? "Today" : days === 1 ? "Yesterday" : shortDate(day);
  return `${date}, ${timeLabel(made, at.timeZone)}`;
}
