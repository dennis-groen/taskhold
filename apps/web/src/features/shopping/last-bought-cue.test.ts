import { describe, expect, it } from "vitest";

import { lastBoughtCue } from "./last-bought-cue.ts";

const now = Temporal.Instant.from("2026-11-05T12:00:00Z");
const daysAgo = (days: number) => now.subtract({ hours: 24 * days }).toString();

describe("lastBoughtCue", () => {
  it("formats age and usual cadence in warm, consistent copy", () => {
    expect(lastBoughtCue(daysAgo(0), null, now, "UTC")).toBe("Bought today");
    expect(lastBoughtCue(daysAgo(1), null, now, "UTC")).toBe("Bought yesterday");
    expect(lastBoughtCue(daysAgo(5), 7, now, "UTC")).toBe("Bought 5 days ago · weekly");
    expect(lastBoughtCue(daysAgo(10), 14, now, "UTC")).toBe("Bought 10 days ago · every 2 weeks");
    expect(lastBoughtCue(daysAgo(21), 30, now, "UTC")).toBe("Bought 3 weeks ago · monthly");
    expect(lastBoughtCue(daysAgo(65), 4, now, "UTC")).toBe(
      "Last bought in September · every 4 days",
    );
    expect(lastBoughtCue(daysAgo(350), null, now, "UTC")).toBe("Last bought in November 2025");
  });

  it("counts calendar days where you are, not 24-hour blocks", () => {
    // 23:00 in Amsterdam the evening before, 09:00 the next morning: under 24 hours, but yesterday
    const lastNight = "2026-11-04T22:00:00Z";
    const thisMorning = Temporal.Instant.from("2026-11-05T08:00:00Z");
    expect(lastBoughtCue(lastNight, null, thisMorning, "Europe/Amsterdam")).toBe(
      "Bought yesterday",
    );
    // Still July in UTC, but already 1 August in Amsterdam
    expect(lastBoughtCue("2026-07-31T23:30:00Z", null, now, "Europe/Amsterdam")).toBe(
      "Last bought in August",
    );
  });
});
