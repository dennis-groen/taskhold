import { describe, expect, it } from "vitest";

import { switchesOnReturn, switchOutcome } from "./new-version.ts";

const minutes = (count: number) => Temporal.Duration.from({ minutes: count });
const seconds = (count: number) => Temporal.Duration.from({ seconds: count });

// Came back after an hour, just now, without touching anything
const justBack = { hiddenFor: minutes(60), sinceReturn: seconds(0), busy: false };

describe("switching to a new version when the app comes back", () => {
  it("switches after half an hour or more in the background", () => {
    expect(switchesOnReturn({ ...justBack, hiddenFor: minutes(30) })).toBe(true);
    expect(switchesOnReturn({ ...justBack, hiddenFor: minutes(60 * 24) })).toBe(true);
  });

  it("waits when the person only looked away for a moment", () => {
    expect(switchesOnReturn({ ...justBack, hiddenFor: minutes(29) })).toBe(false);
  });

  it("waits while a sheet is open, a field is in use, or something was touched", () => {
    expect(switchesOnReturn({ ...justBack, busy: true })).toBe(false);
  });

  it("still switches when the new version turns up a few seconds after coming back", () => {
    expect(switchesOnReturn({ ...justBack, sinceReturn: seconds(10) })).toBe(true);
  });

  it("waits for the next return once the person has had time to start reading", () => {
    expect(switchesOnReturn({ ...justBack, sinceReturn: seconds(11) })).toBe(false);
  });
});

describe("how a switch by hand went, after its reload", () => {
  it("switched when the page now runs another build", () => {
    expect(switchOutcome("2026-12-08T10:00:00Z", "2026-12-08T11:00:00Z")).toBe("switched");
  });

  it("didn't when the reload came back to the build it left", () => {
    expect(switchOutcome("2026-12-08T10:00:00Z", "2026-12-08T10:00:00Z")).toBe("same");
  });
});
