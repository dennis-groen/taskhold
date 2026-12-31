export function lastBoughtCue(
  lastBoughtAt: string,
  usualDays: number | null,
  now: Temporal.Instant,
  timeZone: string = Temporal.Now.timeZoneId(),
): string {
  const lastZoned = Temporal.Instant.from(lastBoughtAt).toZonedDateTimeISO(timeZone);
  const today = now.toZonedDateTimeISO(timeZone).toPlainDate();
  const days = Math.max(0, lastZoned.toPlainDate().until(today).days);
  const age = boughtAgo(days, lastZoned);
  const cycle = usualDays === null ? null : cycleName(usualDays);
  return cycle ? `${age} · ${cycle}` : age;
}

function boughtAgo(days: number, last: Temporal.ZonedDateTime): string {
  if (days === 0) return "Bought today";
  if (days === 1) return "Bought yesterday";
  if (days < 14) return `Bought ${days} days ago`;
  if (days < 45) return `Bought ${Math.round(days / 7)} weeks ago`;
  if (days > 330) {
    return `Last bought in ${last.toLocaleString("en", { month: "long", year: "numeric" })}`;
  }
  return `Last bought in ${last.toLocaleString("en", { month: "long" })}`;
}

function cycleName(usualDays: number): string | null {
  if (usualDays <= 1) return null;
  if (usualDays >= 6 && usualDays <= 8) return "weekly";
  if (usualDays >= 12 && usualDays <= 16) return "every 2 weeks";
  if (usualDays >= 19 && usualDays <= 23) return "every 3 weeks";
  if (usualDays >= 26 && usualDays <= 34) return "monthly";
  return `every ${usualDays} days`;
}
