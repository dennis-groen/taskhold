export function today(): string {
  return Temporal.Now.plainDateISO().toString();
}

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

export function groupCount(
  group: string,
  rows: readonly { done: boolean }[],
): { count: number | string; late: boolean } {
  if (group !== "overdue" && group !== "today") return { count: rows.length, late: false };
  const left = rows.filter((row) => !row.done).length;
  if (left === 0) return { count: "All done", late: false };
  return group === "today" ? { count: `${left} left`, late: false } : { count: left, late: true };
}

export function pastDateLabel(date: string, on: string): string {
  const days = daysBetween(date, on);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return shortDate(date);
}

export function shortDate(date: string): string {
  return Temporal.PlainDate.from(date).toLocaleString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

export function pickedDate(date: string, on: string): string {
  const far = Math.abs(daysBetween(on, date)) > FAR_OFF_DAYS;
  return far ? `${shortDate(date)} ${Temporal.PlainDate.from(date).year}` : shortDate(date);
}

const FAR_OFF_DAYS = 330;

export function rowDueLabel(dueOn: string, on: string): string | null {
  const days = daysBetween(on, dueOn);
  if (days === -1) return "Yesterday";
  if (days < 0) return `${-days} days late`;
  if (days === 0) return null;
  if (days === 1) return "Tomorrow";
  return shortDate(dueOn);
}

export function localDate(instant: string): string {
  return Temporal.Instant.from(instant)
    .toZonedDateTimeISO(Temporal.Now.timeZoneId())
    .toPlainDate()
    .toString();
}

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

export function onDay(label: string): string {
  const mid = midSentence(label);
  return mid === label ? `on ${label}` : mid;
}

export function midSentence(label: string): string {
  return /^(Today|Tomorrow|Yesterday)$/.test(label) ? label.toLowerCase() : label;
}

export function nextDue(dueOn: string, on: string): string {
  const when = rowDueLabel(dueOn, on);
  return when && when !== shortDate(dueOn)
    ? `Next due ${when.toLowerCase()}, ${shortDate(dueOn)}`
    : `Next due ${shortDate(dueOn)}`;
}

export function timeLabel(at: Temporal.Instant, timeZone: string): string {
  return at
    .toZonedDateTimeISO(timeZone)
    .toLocaleString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export function momentLabel(
  made: Temporal.Instant,
  day: string,
  at: { today: string; timeZone: string },
): string {
  const days = daysBetween(day, at.today);
  const date = days <= 0 ? "Today" : days === 1 ? "Yesterday" : shortDate(day);
  return `${date}, ${timeLabel(made, at.timeZone)}`;
}
