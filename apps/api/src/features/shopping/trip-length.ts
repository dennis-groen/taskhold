const TRIP_LASTS = Temporal.Duration.from({ hours: 2 });

export function oldestRunningStart(now: Temporal.Instant): Temporal.Instant {
  return now.subtract(TRIP_LASTS);
}
