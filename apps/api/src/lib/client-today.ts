const DAYS_A_CHANGE_CAN_WAIT = 7;

export function couldBeToday(
  date: Temporal.PlainDate,
  utcToday = Temporal.Now.plainDateISO("UTC"),
): boolean {
  const days = utcToday.until(date, { largestUnit: "days" }).days;
  return days <= 1 && days >= -(1 + DAYS_A_CHANGE_CAN_WAIT);
}
