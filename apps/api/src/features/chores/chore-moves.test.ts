// What marking a chore done, skipping it, putting it off and taking a tick or skip back do when the
// change arrives, late ones included, without the database. late-changes.test.ts plays the same
// cases through the API; the web app shows the same results before the API answers.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { dates, lastEntries, rules } from "../../../test/schedule-arbitraries.ts";
import { markDone, movedSince, type ChoreSchedule } from "./chore-schedule.ts";
import { lateMove, skipTime, takeBack, tick, type ChoreState } from "./chore-moves.ts";

const date = (text: string) => Temporal.PlainDate.from(text);
const today = date("2026-11-09");
const weekly = { every: 1, unit: "week" } as const;

const schedule = (overrides: Partial<ChoreSchedule> = {}): ChoreSchedule => ({
  repeat: weekly,
  dueOn: today,
  last: null,
  ...overrides,
});

/** The defaults are a weekly chore due today, never done, not held */
function chore(
  overrides: Partial<ChoreSchedule> = {},
  state: Partial<ChoreState> = {},
): ChoreState {
  const shown = schedule(overrides);
  return { stored: shown, shown, heldFrom: null, lastFrom: null, ...state };
}

const doneOn = (on: string) => ({ on: date(on), skipped: false });
/** Moved on by a tick or skip on `on`: due a week later, so the entry stands */
const movedOn = (last: { on: Temporal.PlainDate; skipped: boolean }) => ({
  last,
  dueOn: last.on.add({ weeks: 1 }),
});

const skippedOn = (on: string) => ({ on: date(on), skipped: true });
/** Every Monday: today is one */
const mondays = { kind: "fixed", unit: "week", every: 1, days: [1], anchor: today } as const;

/** Held by time away from 5 November, home on the 20th, due on the 7th as stored */
const held = (): ChoreState => ({
  stored: schedule({ dueOn: date("2026-11-07") }),
  shown: schedule({ dueOn: date("2026-11-20") }),
  heldFrom: date("2026-11-05"),
  lastFrom: null,
});

/** Skipped today by a housemate: from today to next Monday */
const skippedToday = (lastFrom: Temporal.PlainDate | null) =>
  chore(
    { repeat: mondays, dueOn: date("2026-11-16"), last: skippedOn("2026-11-09") },
    { lastFrom },
  );

describe("tick", () => {
  it("moves a repeating chore on from today", () => {
    expect(tick(chore(), today)).toEqual({
      kind: "done",
      dueOn: date("2026-11-16"),
      shownDueOn: date("2026-11-16"),
    });
  });

  it.each([
    ["ticked on a later day", chore(movedOn(doneOn("2026-11-10"))), "overtaken"],
    ["skipped on a later day", chore(movedOn(skippedOn("2026-11-10"))), "overtaken"],
    ["ticked today already", chore(movedOn(doneOn("2026-11-09"))), "unchanged"],
    ["a one-off that's done", chore({ repeat: null, last: doneOn("2026-11-01") }), "unchanged"],
  ])("changes nothing when %s", (_, before, kind) => {
    expect(tick(before, today, today)).toEqual({ kind });
  });

  it("marks a one-off chore done, keeping its date", () => {
    expect(tick(chore({ repeat: null }), today)).toEqual({
      kind: "done",
      dueOn: today,
      shownDueOn: today,
    });
  });

  it("counts for the time a housemate skipped today when the device didn't see the skip", () => {
    expect(tick(skippedToday(today), today, date("2026-11-02"))).toEqual({
      kind: "done",
      dueOn: date("2026-11-16"),
      shownDueOn: date("2026-11-16"),
    });
    // Nothing on the device at all is unseen too
    expect(tick(skippedToday(today), today, null)).toMatchObject({ dueOn: date("2026-11-16") });
  });

  it.each([
    ["the device saw the skip", today, today],
    ["the app is older and doesn't say", today, undefined],
    ["the date skipped from isn't known", null, date("2026-11-02")],
  ])("counts for the time after the skip when %s", (_, lastFrom, lastOn) => {
    expect(tick(skippedToday(lastFrom), today, lastOn)).toMatchObject({
      kind: "done",
      dueOn: date("2026-11-23"),
    });
  });

  it("ignores a tick today the device didn't see: ticking again changes nothing", () => {
    const before = chore(movedOn(doneOn("2026-11-09")), { lastFrom: date("2026-11-02") });
    expect(tick(before, today, date("2026-11-02"))).toEqual({ kind: "unchanged" });
  });

  it("shows a held chore on its day home when the same time away holds its next date", () => {
    expect(tick(held(), today)).toEqual({
      kind: "done",
      dueOn: date("2026-11-16"),
      shownDueOn: date("2026-11-20"),
    });
  });

  it("shows a held chore's next date when it falls after the day home", () => {
    const monthly = { every: 4, unit: "week" } as const;
    const before = held();
    const state = { ...before, shown: { ...before.shown, repeat: monthly } };
    expect(tick(state, today)).toMatchObject({ shownDueOn: date("2026-12-07") });
  });

  it("without lastOn, gives markDone's answer unless the chore moved on since", async () => {
    await fc.assert(
      fc.property(
        rules,
        fc.option(dates, { nil: null }),
        lastEntries,
        dates,
        (repeat, dueOn, last, on) => {
          const shown = { repeat, dueOn: repeat ? (dueOn ?? on) : dueOn, last };
          const answer = tick({ stored: shown, shown, heldFrom: null, lastFrom: dueOn }, on);
          const done = markDone(shown, on);
          if (movedSince(shown, on)) expect(answer).toEqual({ kind: "overtaken" });
          else if (done.kind === "unchanged") expect(answer).toEqual(done);
          else expect(answer).toEqual({ ...done, shownDueOn: done.dueOn });
        },
      ),
    );
  });

  it("never shows a held chore due before its stored next date", async () => {
    await fc.assert(
      fc.property(
        rules,
        dates,
        dates,
        dates,
        lastEntries,
        dates,
        (repeat, dueOn, home, heldFrom, last, on) => {
          const stored = { repeat, dueOn, last };
          const state = { stored, shown: { ...stored, dueOn: home }, heldFrom, lastFrom: null };
          const answer = tick(state, on);
          if (answer.kind !== "done" || !answer.dueOn || !answer.shownDueOn) return;
          expect(
            Temporal.PlainDate.compare(answer.shownDueOn, answer.dueOn),
          ).toBeGreaterThanOrEqual(0);
        },
      ),
    );
  });
});

describe("skipTime", () => {
  it("moves a repeating chore one repeat on", () => {
    expect(skipTime(chore(), today)).toEqual({
      kind: "moved",
      dueOn: date("2026-11-16"),
      shownDueOn: date("2026-11-16"),
    });
  });

  it.each([
    ["a one-off chore", chore({ repeat: null }), today, "not-repeating"],
    // Not repeating comes first, whatever else happened
    [
      "a one-off ticked on a later day",
      chore({ repeat: null, last: doneOn("2026-11-10") }),
      today,
      "not-repeating",
    ],
    ["ticked on a later day", chore(movedOn(doneOn("2026-11-10"))), today, "overtaken"],
    ["skipped on a later day", chore(movedOn(skippedOn("2026-11-10"))), today, "overtaken"],
    ["ticked today unseen", chore(movedOn(doneOn("2026-11-09"))), date("2026-11-02"), "overtaken"],
    ["skipped today unseen", chore(movedOn(skippedOn("2026-11-09"))), null, "overtaken"],
    ["skipped today already", chore(movedOn(skippedOn("2026-11-09"))), today, "unchanged"],
    [
      "skipped today, from an older app",
      chore(movedOn(skippedOn("2026-11-09"))),
      undefined,
      "unchanged",
    ],
  ])("%s: %s", (_, before, lastOn, kind) => {
    expect(skipTime(before, today, lastOn)).toEqual({ kind });
  });

  it("skips after a tick today the device saw", () => {
    const before = chore({ dueOn: date("2026-11-16"), last: doneOn("2026-11-09") });
    expect(skipTime(before, today, today)).toMatchObject({
      kind: "moved",
      dueOn: date("2026-11-23"),
    });
  });

  it("ignores lastOn from an older app (undefined)", () => {
    const before = chore({ dueOn: date("2026-11-16"), last: doneOn("2026-11-09") });
    expect(skipTime(before, today)).toMatchObject({ kind: "moved" });
  });

  it("shows a held chore on its day home when the same time away holds its next date", () => {
    expect(skipTime(held(), today)).toEqual({
      kind: "moved",
      // Skipped from its day home, as shown
      dueOn: date("2026-11-27"),
      shownDueOn: date("2026-11-27"),
    });
    const close = { ...held(), shown: schedule({ dueOn: date("2026-11-12") }) };
    expect(skipTime(close, today)).toMatchObject({ kind: "moved", shownDueOn: date("2026-11-19") });
  });
});

describe("lateMove", () => {
  const was = { dueOn: date("2026-11-09"), last: doneOn("2026-11-02") };
  const moved = { dueOn: date("2026-11-10"), last: doneOn("2026-11-02") };
  const seen = { ifDueOn: date("2026-11-09"), ifLastOn: date("2026-11-02") };

  it.each([
    ["without ifDueOn (an older app)", schedule(moved), schedule(moved), {}, false],
    ["when neither changed", schedule(was), schedule(was), seen, false],
    ["when only the stored date changed", schedule(moved), schedule(was), seen, false],
    ["when only the shown date changed", schedule(was), schedule(moved), seen, false],
    ["when both changed", schedule(moved), schedule(moved), seen, true],
    [
      "when it was ticked since on another day",
      schedule({ ...was, last: doneOn("2026-11-05") }),
      schedule({ ...was, last: doneOn("2026-11-05") }),
      seen,
      true,
    ],
    [
      "when it was never done and ifLastOn is left out",
      schedule({ ...was, last: null }),
      schedule({ ...was, last: null }),
      { ifDueOn: was.dueOn },
      false,
    ],
  ])("%s", (_, stored, shown, made, late) => {
    expect(lateMove({ stored, shown }, made)).toBe(late);
  });
});

describe("takeBack", () => {
  const latest = {
    id: "newest",
    previousDueOn: date("2026-11-02"),
    nextDueOn: date("2026-11-09"),
  };
  const repeating = { repeats: true, dueOn: date("2026-11-09"), latest };

  it("puts a repeating chore's date back", () => {
    expect(takeBack(repeating, "newest")).toEqual({
      kind: "taken-back",
      entryId: "newest",
      dueOn: date("2026-11-02"),
    });
    // An older app names no entry, and takes back the newest
    expect(takeBack(repeating)).toEqual(takeBack(repeating, "newest"));
  });

  it.each([
    ["an entry that isn't the newest", repeating, "older", { kind: "overtaken" }],
    [
      "an entry when there are none",
      { ...repeating, latest: null },
      "newest",
      { kind: "overtaken" },
    ],
    [
      "nothing, when there are no entries",
      { ...repeating, latest: null },
      undefined,
      { kind: "nothing-to-undo" },
    ],
    [
      "a one-off's tick, leaving its date",
      { ...repeating, repeats: false },
      "newest",
      { kind: "taken-back", entryId: "newest", dueOn: null },
    ],
    [
      "a tick from when it had no date, leaving its date",
      { ...repeating, latest: { ...latest, previousDueOn: null } },
      "newest",
      { kind: "taken-back", entryId: "newest", dueOn: null },
    ],
    [
      "a tick whose date was changed by hand since, leaving that date",
      { ...repeating, dueOn: date("2026-11-12") },
      "newest",
      { kind: "taken-back", entryId: "newest", dueOn: null },
    ],
    [
      "a tick on a chore with no date now",
      { ...repeating, dueOn: null },
      "newest",
      { kind: "taken-back", entryId: "newest", dueOn: null },
    ],
    [
      "a one-off's tick that set no next date",
      { ...repeating, dueOn: null, latest: { ...latest, nextDueOn: null } },
      "newest",
      { kind: "taken-back", entryId: "newest", dueOn: date("2026-11-02") },
    ],
  ])("takes back %s", (_, before, entryId, answer) => {
    expect(takeBack(before, entryId)).toEqual(answer);
  });
});
