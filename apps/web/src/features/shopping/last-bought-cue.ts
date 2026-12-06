// The line under a Buy again row saying when it was last bought, and how often it usually is
import { m } from "@/paraglide/messages.js";

/** Warm, plain hint for a row in the Buy again sheet: "5 days ago · weekly" */
export function lastBoughtCue(
  lastBoughtAt: string,
  usualDays: number | null,
  now: Temporal.Instant,
  /** Whose calendar "today" and "yesterday" follow; the device's own by default */
  timeZone: string = Temporal.Now.timeZoneId(),
): string {
  // Calendar days where you are, so something bought at 23:00 last night reads "yesterday"
  const lastZoned = Temporal.Instant.from(lastBoughtAt).toZonedDateTimeISO(timeZone);
  const today = now.toZonedDateTimeISO(timeZone).toPlainDate();
  const days = Math.max(0, lastZoned.toPlainDate().until(today).days);
  const age = boughtAgo(days, lastZoned);
  const cycle = usualDays === null ? null : cycleName(usualDays);
  return cycle ? m.buy_again_age_cycle({ age, cycle }) : age;
}

/** "Bought 5 days ago", from whole calendar days since `last` */
function boughtAgo(days: number, last: Temporal.ZonedDateTime): string {
  if (days === 0) return m.buy_again_bought_today();
  if (days === 1) return m.buy_again_bought_yesterday();
  if (days < 14) return m.buy_again_bought_days_ago({ count: days });
  if (days < 45) return m.buy_again_bought_weeks_ago({ count: Math.round(days / 7) });
  if (days > 330) {
    return m.buy_again_last_bought_in({
      month: last.toLocaleString("en", { month: "long", year: "numeric" }),
    });
  }
  return m.buy_again_last_bought_in({ month: last.toLocaleString("en", { month: "long" }) });
}

/** "weekly", "every 10 days", or null for something bought daily or more */
function cycleName(usualDays: number): string | null {
  if (usualDays <= 1) return null;
  if (usualDays >= 6 && usualDays <= 8) return m.buy_again_weekly();
  if (usualDays >= 12 && usualDays <= 16) return m.buy_again_every_2_weeks();
  if (usualDays >= 19 && usualDays <= 23) return m.buy_again_every_3_weeks();
  if (usualDays >= 26 && usualDays <= 34) return m.buy_again_monthly();
  return m.buy_again_every_days({ count: usualDays });
}
