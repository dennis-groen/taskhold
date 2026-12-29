// The schedule rules on their own, without the database. chores.test.ts covers the routes that
// apply them; the web app shows the same results before the API answers.
import { describe, expect, it } from "vitest";

import {
  changedSince,
  canPutOff,
  heldAgain,
  heldDueOn,
  isDone,
  markDone,
  movedSince,
  unseenOn,
  nextFixedDay,
  skip,
  type ChoreSchedule,
  type HeldChore,
  type Trip,
} from "./chore-schedule.ts";

const date = (text: string) => Temporal.PlainDate.from(text);
const today = date("2026-11-09");
const weekly = { every: 1, unit: "week" } as const;

/** A chore as the rules see it; the defaults are a weekly chore due today, never done */
function chore(overrides: Partial<ChoreSchedule> = {}): ChoreSchedule {
  return { repeat: weekly, dueOn: today, last: null, ...overrides };
}

const doneOn = (on: string) => ({ on: date(on), skipped: false });
const skippedOn = (on: string) => ({ on: date(on), skipped: true });

describe("isDone", () => {
  it.each([
    ["a one-off chore marked done", chore({ repeat: null, last: doneOn("2026-11-01") }), true],
    ["a one-off chore never done", chore({ repeat: null }), false],
    // It stopped repeating after a skip: the skip doesn't make it done
    [
      "a one-off chore whose last entry is a skip",
      chore({ repeat: null, last: skippedOn("2026-11-01") }),
      false,
    ],
    ["a repeating chore, even done today", chore({ last: doneOn("2026-11-09") }), false],
  ])("%s: %s", (_name, schedule, done) => {
    expect(isDone(schedule)).toBe(done);
  });
});

describe("movedSince", () => {
  it.each([
    ["never touched", "2026-11-16", null, false],
    ["ticked the same day", "2026-11-16", doneOn("2026-11-09"), false],
    ["skipped the day after", "2026-11-17", skippedOn("2026-11-10"), true],
    ["done the day after", "2026-11-17", doneOn("2026-11-10"), true],
    ["done the day after, then set back to that day", "2026-11-10", doneOn("2026-11-10"), false],
  ])("one %s", (_name, dueOn, last, moved) => {
    expect(movedSince(chore({ dueOn: date(dueOn), last }), today)).toBe(moved);
  });
});

describe("unseenOn", () => {
  const next = date("2026-11-16");
  const [before, now] = [date("2026-11-02"), date("2026-11-09")];
  it.each([
    ["done today, which the app showed", doneOn("2026-11-09"), next, now, false],
    ["done today, after the app showed an earlier time", doneOn("2026-11-09"), next, before, true],
    ["skipped today, after the app showed none", skippedOn("2026-11-09"), next, null, true],
    ["done today, sent by an older app", doneOn("2026-11-09"), next, undefined, false],
    ["done another day", doneOn("2026-11-02"), next, null, false],
    ["never done", null, next, null, false],
    ["done today, then set back to today", doneOn("2026-11-09"), now, before, false],
  ])("one %s", (_name, last, dueOn, lastOn, unseen) => {
    expect(unseenOn(chore({ dueOn, last }), today, lastOn)).toBe(unseen);
  });
});

describe("changedSince", () => {
  const seen = { dueOn: "2026-11-09", lastOn: "2026-11-02" };
  it.each([
    ["is as it was seen", { last: doneOn("2026-11-02") }, seen, false],
    ["was never done, then or now", { last: null }, { ...seen, lastOn: null }, false],
    ["is due another day", { dueOn: date("2026-11-10"), last: doneOn("2026-11-02") }, seen, true],
    ["has no date any more", { dueOn: null, last: doneOn("2026-11-02") }, seen, true],
    ["was done since, due the same day", { last: doneOn("2026-11-08") }, seen, true],
    [
      "was done for the first time",
      { last: doneOn("2026-11-08") },
      { ...seen, lastOn: null },
      true,
    ],
    ["had its last time taken back", { last: null }, seen, true],
  ])("a chore that %s", (_name, now, was, changed) => {
    expect(changedSince(chore(now), was)).toBe(changed);
  });
});

describe("a chore set back to the day it was done or skipped", () => {
  it("can be done and skipped again that day", () => {
    expect(markDone(chore({ last: doneOn("2026-11-09") }), today).kind).toBe("done");
    expect(skip(chore({ last: skippedOn("2026-11-09") }), today).kind).toBe("moved");
  });
});

describe("markDone", () => {
  it("counts the next due date from the day it was done, not from when it was due", () => {
    expect(markDone(chore({ dueOn: date("2026-11-01") }), today)).toEqual({
      kind: "done",
      dueOn: date("2026-11-16"),
    });
  });

  it("adds days and weeks to calendar dates, across daylight saving changes and years", () => {
    const due = (repeat: ChoreSchedule["repeat"], on: string) =>
      markDone(chore({ repeat }), date(on));
    expect(due({ every: 1, unit: "day" }, "2026-03-28")).toEqual({
      kind: "done",
      dueOn: date("2026-03-29"),
    });
    expect(due({ every: 2, unit: "week" }, "2026-03-28")).toEqual({
      kind: "done",
      dueOn: date("2026-04-11"),
    });
    expect(due({ every: 3, unit: "day" }, "2026-12-30")).toEqual({
      kind: "done",
      dueOn: date("2027-01-02"),
    });
  });

  it("leaves a one-off chore's date as it was", () => {
    expect(markDone(chore({ repeat: null, dueOn: date("2026-11-20") }), today)).toEqual({
      kind: "done",
      dueOn: date("2026-11-20"),
    });
  });

  it("changes nothing for a one-off chore that's done, whenever it was done", () => {
    const done = chore({ repeat: null, last: doneOn("2026-10-01") });
    expect(markDone(done, today)).toEqual({ kind: "unchanged" });
  });
});

describe("skip", () => {
  it.each([
    ["due today", "2026-11-09", "2026-11-16"],
    // Overdue: from today, so it isn't overdue again straight away
    ["overdue", "2026-11-05", "2026-11-16"],
    ["due later", "2026-11-10", "2026-11-17"],
  ])("moves a chore %s one repeat on", (_name, dueOn, next) => {
    expect(skip(chore({ dueOn: date(dueOn) }), today)).toEqual({
      kind: "moved",
      dueOn: date(next),
    });
  });

  it("changes nothing when it was skipped already today", () => {
    expect(
      skip(chore({ dueOn: date("2026-11-16"), last: skippedOn("2026-11-09") }), today),
    ).toEqual({
      kind: "unchanged",
    });
  });

  it("can skip after it was done earlier the same day", () => {
    expect(skip(chore({ last: doneOn("2026-11-09") }), today).kind).toBe("moved");
  });

  it("only skips repeating chores", () => {
    expect(skip(chore({ repeat: null }), today)).toEqual({ kind: "not-repeating" });
  });
});

describe("canPutOff", () => {
  it.each([
    ["due today", chore(), true],
    ["overdue", chore({ dueOn: date("2026-11-01") }), true],
    ["due later", chore({ dueOn: date("2026-11-10") }), false],
    ["without a due date", chore({ repeat: null, dueOn: null }), false],
    ["a one-off chore that's done", chore({ repeat: null, last: doneOn("2026-11-08") }), false],
  ])("%s: %s", (_name, schedule, allowed) => {
    expect(canPutOff(schedule, today)).toBe(allowed);
  });
});

describe("fixed repeats", () => {
  // 2026-11-09 is a Monday. Bins every Monday, anchored on the first Monday they were due.
  const mondays = {
    kind: "fixed",
    unit: "week",
    every: 1,
    days: [1],
    anchor: date("2026-11-02"),
  } as const;

  it("lands on the first fixed day after today when done late, dropping missed days", () => {
    const late = chore({ repeat: mondays, dueOn: date("2026-10-26") });
    expect(markDone(late, date("2026-11-11"))).toEqual({
      kind: "done",
      dueOn: date("2026-11-16"),
    });
  });

  it("counts doing it early for the day it was due", () => {
    // Done on Saturday, due Monday: next due the Monday after
    const early = chore({ repeat: mondays, dueOn: date("2026-11-16") });
    expect(markDone(early, date("2026-11-14"))).toEqual({
      kind: "done",
      dueOn: date("2026-11-23"),
    });
  });

  it("keeps an every-other-week rhythm on its anchor's weeks, whatever day it was done", () => {
    const fortnightly = { ...mondays, every: 2 };
    // Anchored on Monday 2nd, so the 16th and 30th are on. Put off from the 16th to Tuesday 17th
    // and done then: the 23rd is an off week
    const putOff = chore({ repeat: fortnightly, dueOn: date("2026-11-17") });
    expect(markDone(putOff, date("2026-11-17"))).toEqual({
      kind: "done",
      dueOn: date("2026-11-30"),
    });
  });

  it("falls on any of several weekdays", () => {
    const monThu = { ...mondays, days: [1, 4] };
    expect(markDone(chore({ repeat: monThu }), today)).toEqual({
      kind: "done",
      dueOn: date("2026-11-12"),
    });
  });

  it.each([
    ["the 1st", 1, "2026-11-01", "2026-12-01"],
    ["the last day, in a 30-day month", -1, "2026-11-01", "2026-11-30"],
    ["the last day, in February", -1, "2027-02-01", "2027-02-28"],
    ["the last day, from the last day", -1, "2027-01-31", "2027-02-28"],
  ])("lands monthly on %s", (_name, day, dueOn, next) => {
    const monthly = {
      kind: "fixed",
      unit: "month",
      every: 1,
      days: [day],
      anchor: date(dueOn),
    } as const;
    expect(markDone(chore({ repeat: monthly, dueOn: date(dueOn) }), date(dueOn))).toEqual({
      kind: "done",
      dueOn: date(next),
    });
  });

  it.each([
    ["the first Monday", 1, 1, 1, "2026-11-02", "2026-12-07"],
    ["the first Monday, when that's the 1st", 1, 1, 1, "2027-01-04", "2027-02-01"],
    ["the last Friday, a month's fifth", 1, -1, 5, "2026-12-25", "2027-01-29"],
    ["the fourth Thursday, over the year's end", 1, 4, 4, "2026-12-24", "2027-01-28"],
    ["the first Monday of every third month", 3, 1, 1, "2026-11-02", "2027-02-01"],
    ["the first Monday of a month once a year", 12, 1, 1, "2026-06-01", "2027-06-07"],
  ] as const)("lands on %s", (_name, every, week, weekday, dueOn, next) => {
    const repeat = {
      kind: "fixed",
      unit: "month",
      every,
      week,
      weekday,
      anchor: date(dueOn),
    } as const;
    expect(markDone(chore({ repeat, dueOn: date(dueOn) }), date(dueOn))).toEqual({
      kind: "done",
      dueOn: date(next),
    });
  });

  it("keeps the months of a quarterly chore done two months late", () => {
    const repeat = {
      kind: "fixed",
      unit: "month",
      every: 3,
      days: [1],
      anchor: date("2026-09-01"),
    } as const;
    expect(markDone(chore({ repeat, dueOn: date("2026-09-01") }), today)).toEqual({
      kind: "done",
      dueOn: date("2026-12-01"),
    });
  });

  it.each([
    ["due today", "2026-11-09", "2026-11-12"],
    ["overdue", "2026-11-02", "2026-11-12"],
    ["due later", "2026-11-12", "2026-11-16"],
  ])("skips a chore %s to its next fixed day", (_name, dueOn, next) => {
    const monThu = { ...mondays, days: [1, 4] };
    expect(skip(chore({ repeat: monThu, dueOn: date(dueOn) }), today)).toEqual({
      kind: "moved",
      dueOn: date(next),
    });
  });

  it("fails for a rule with no possible day", () => {
    const never = { ...mondays, days: [0, 8] };
    expect(() => markDone(chore({ repeat: never }), today)).toThrow("falls on no day");
  });

  it("goes to the nearest of its days whatever order they're in", () => {
    const thuMon = { ...mondays, days: [4, 1] };
    expect(nextFixedDay(thuMon, date("2026-11-09"))).toEqual(date("2026-11-12"));
    expect(nextFixedDay(thuMon, date("2026-11-12"))).toEqual(date("2026-11-16"));
  });
});

describe("heldDueOn", () => {
  const me = "me";
  const sam = "sam";
  const members = [me, sam];
  /** Away 20 Dec to 3 Jan: home again on 4 Jan */
  const christmas = { firstDay: date("2026-12-20"), lastDay: date("2027-01-03"), memberIds: [me] };
  const held = (overrides: Partial<HeldChore>, trips: readonly Trip[], on = "2026-12-15") =>
    heldDueOn(
      { repeat: weekly, dueOn: date("2026-12-22"), assigneeId: me, ...overrides },
      { trips, memberIds: members, today: date(on) },
    );

  it("brings a chore due while its assignee is away back on their first day home", () => {
    expect(held({}, [christmas])).toEqual({
      dueOn: date("2027-01-04"),
      held: true,
      heldFrom: date("2026-12-20"),
    });
  });

  it("counts the trip's first and last day as away", () => {
    expect(held({ dueOn: date("2026-12-20") }, [christmas]).dueOn).toEqual(date("2027-01-04"));
    expect(held({ dueOn: date("2027-01-03") }, [christmas]).dueOn).toEqual(date("2027-01-04"));
  });

  it("leaves a chore due before or after the trip as it is", () => {
    expect(held({ dueOn: date("2027-01-04") }, [christmas])).toEqual({
      dueOn: date("2027-01-04"),
      held: false,
      heldFrom: null,
    });
    expect(held({ dueOn: date("2026-12-19") }, [christmas])).toEqual({
      dueOn: date("2026-12-19"),
      held: false,
      heldFrom: null,
    });
  });

  it("holds a chore that was overdue when they left, once the trip has started", () => {
    const overdue = { dueOn: date("2026-12-10") };
    expect(held(overdue, [christmas], "2026-12-15").dueOn).toEqual(date("2026-12-10"));
    expect(held(overdue, [christmas], "2026-12-21")).toEqual({
      dueOn: date("2027-01-04"),
      held: true,
      heldFrom: date("2026-12-20"),
    });
  });

  it("keeps the date home after the trip but no longer calls it held", () => {
    expect(held({}, [christmas], "2027-01-05")).toEqual({
      dueOn: date("2027-01-04"),
      held: false,
      heldFrom: null,
    });
  });

  it("doesn't hold a chore assigned to someone who is home", () => {
    expect(held({ assigneeId: sam }, [christmas]).held).toBe(false);
  });

  it("holds a chore assigned to nobody only while every member is away", () => {
    expect(held({ assigneeId: null }, [christmas]).held).toBe(false);
    const together = { ...christmas, memberIds: members };
    expect(held({ assigneeId: null }, [together]).dueOn).toEqual(date("2027-01-04"));
  });

  it("holds a chore assigned to nobody for the days separate trips overlap", () => {
    const samsTrip = {
      firstDay: date("2026-12-22"),
      lastDay: date("2027-01-01"),
      memberIds: [sam],
    };
    expect(held({ assigneeId: null }, [christmas, samsTrip]).dueOn).toEqual(date("2027-01-02"));
    expect(held({ assigneeId: null, dueOn: date("2026-12-21") }, [christmas, samsTrip]).held).toBe(
      false,
    );
  });

  it("treats a chore assigned to someone who left as assigned to nobody", () => {
    expect(held({ assigneeId: "gone" }, [{ ...christmas, memberIds: members }]).held).toBe(true);
    expect(held({ assigneeId: "gone" }, [christmas]).held).toBe(false);
  });

  it("joins trips that follow on from each other", () => {
    const first = { ...christmas, lastDay: date("2026-12-27") };
    const second = { ...christmas, firstDay: date("2026-12-28") };
    expect(held({ dueOn: date("2026-12-26") }, [first, second]).dueOn).toEqual(date("2027-01-04"));
  });

  it("brings a fixed chore back on its first fixed day from the first day home", () => {
    // Tuesdays; home on Monday 4 Jan
    const tuesdays = {
      kind: "fixed",
      unit: "week",
      every: 1,
      days: [2],
      anchor: date("2026-12-22"),
    } as const;
    expect(held({ repeat: tuesdays }, [christmas]).dueOn).toEqual(date("2027-01-05"));
    expect(
      held({ repeat: tuesdays }, [{ ...christmas, lastDay: date("2027-01-04") }]).dueOn,
    ).toEqual(date("2027-01-05"));
  });

  it("counts trips that follow on from each other as one time away, in any order", () => {
    const trip = (firstDay: string, lastDay: string): Trip => ({
      firstDay: date(firstDay),
      lastDay: date(lastDay),
      memberIds: [me],
    });
    const trips = [
      trip("2026-12-26", "2027-01-03"),
      trip("2026-11-20", "2026-11-22"),
      trip("2026-12-20", "2026-12-25"),
      trip("2026-12-01", "2026-12-02"),
    ];
    expect(held({ repeat: null }, trips)).toEqual({
      dueOn: date("2027-01-04"),
      held: true,
      heldFrom: date("2026-12-20"),
    });
  });

  it("holds nothing in a household without members", () => {
    const empty = { trips: [christmas], memberIds: [], today };
    const { dueOn, held: isHeld } = heldDueOn(
      { repeat: null, dueOn: date("2026-12-22"), assigneeId: null },
      empty,
    );
    expect({ dueOn, isHeld }).toEqual({ dueOn: date("2026-12-22"), isHeld: false });
  });

  it.each([
    [
      "50 trips of a year each",
      { repeat: null, dueOn: today, assigneeId: null },
      Array.from({ length: 50 }, (_, i) => today.add({ days: i * 368 })).map((firstDay) => ({
        firstDay,
        lastDay: firstDay.add({ days: 365 }),
        memberIds: members,
      })),
      today.add({ days: 366 }),
    ],
    [
      "a fixed day once a year, away on each of the next 50",
      {
        repeat: { kind: "fixed", unit: "week", every: 52, days: [today.dayOfWeek], anchor: today },
        dueOn: today,
        assigneeId: null,
      } satisfies HeldChore,
      Array.from({ length: 50 }, (_, i) => today.add({ weeks: i * 52 })).map((day) => ({
        firstDay: day,
        lastDay: day,
        memberIds: members,
      })),
      today.add({ weeks: 50 * 52 }),
    ],
  ])(
    "doesn't hold up the API for a household full of chores with %s",
    (_name, full, trips, home) => {
      const started = performance.now();
      for (let chores = 0; chores < 200; chores++) {
        expect(heldDueOn(full, { trips, memberIds: members, today }).dueOn).toEqual(home);
      }
      // About a tenth of a second; going through the days one by one took 10 to 30 seconds
      expect(performance.now() - started).toBeLessThan(3_000);
    },
  );

  it("brings a one-off chore with a date back on the first day home, and leaves one without", () => {
    expect(held({ repeat: null }, [christmas]).dueOn).toEqual(date("2027-01-04"));
    expect(held({ repeat: null, dueOn: null }, [christmas])).toEqual({
      dueOn: null,
      held: false,
      heldFrom: null,
    });
  });
});

describe("heldAgain", () => {
  // Away from Sat 14 Nov until Sun 22 Nov: the chore is shown due Mon 23 Nov
  const shown = { dueOn: date("2026-11-23"), heldFrom: date("2026-11-14") };

  it("holds a next date from the first day away until the day home", () => {
    expect(heldAgain(shown, date("2026-11-16"), date("2026-11-09"))).toBe(true);
    expect(heldAgain(shown, date("2026-11-23"), date("2026-11-09"))).toBe(false);
  });

  it("holds an earlier one only once the time away has begun", () => {
    expect(heldAgain(shown, date("2026-11-12"), date("2026-11-09"))).toBe(false);
    expect(heldAgain(shown, date("2026-11-12"), date("2026-11-15"))).toBe(true);
  });

  it("holds nothing for a chore that isn't held", () => {
    const free = { dueOn: date("2026-11-23"), heldFrom: null };
    expect(heldAgain(free, date("2026-11-16"), date("2026-11-09"))).toBe(false);
  });
});
