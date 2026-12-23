import { describe, expect, it } from "vitest";

import {
  actionToast,
  canUndoNewest,
  doneNote,
  lastDoneLabel,
  choreActions,
} from "./chore-actions.ts";
import type { Chore } from "./chores.api.ts";

// Monday 9 November 2026. The schedule rules themselves are the API's (chore-schedule.ts) and
// tested there; these check what the web app offers and says from them.
const today = "2026-11-09";

const weekly: Chore = {
  id: "bins",
  name: "Bins out",
  repeat: { kind: "rolling", every: 1, unit: "week" },
  dueOn: today,
  assignee: null,
  lastCompletion: null,
  done: false,
  held: false,
  heldFrom: null,
};

const entry = (completedOn: string, skipped: boolean, createdAt = `${completedOn}T08:00:00Z`) => ({
  id: crypto.randomUUID(),
  completedBy: null,
  completedOn,
  skipped,
  createdAt,
});

describe("what can be done to a chore", () => {
  it("keeps a held chore's next date at the day home while that date would be held too", () => {
    // Away from Sat 14 Nov until Sun 22 Nov: the chore comes back Mon 23 Nov
    const held: Chore = { ...weekly, dueOn: "2026-11-23", held: true, heldFrom: "2026-11-14" };
    expect(choreActions(held, today)).toMatchObject({
      markDone: { dueOn: "2026-11-23" },
      skip: { dueOn: "2026-11-30" },
    });
    expect(actionToast(held, "markDone", today)?.detail).toBe("Next due Mon 23 Nov");
    // Once the trip is under way, a date before it would be held as well
    const later = "2026-11-15";
    expect(choreActions(held, later).markDone).toEqual({ dueOn: "2026-11-23" });
    // Before the trip, a date before it isn't
    const early = { ...held, heldFrom: "2026-11-20" };
    expect(choreActions(early, today).markDone).toEqual({ dueOn: "2026-11-16" });
  });

  it("offers marking done, skipping and putting off a repeating chore due today", () => {
    expect(choreActions(weekly, today)).toEqual({
      markDone: { dueOn: "2026-11-16" },
      skip: { dueOn: "2026-11-16" },
      putOff: { dueOn: "2026-11-10" },
    });
  });

  it("offers nothing new once a repeating chore is done today, though it can still be skipped", () => {
    const doneToday = { ...weekly, dueOn: "2026-11-16", lastCompletion: entry(today, false) };
    const actions = choreActions(doneToday, today);
    expect(actions.markDone).toBeNull();
    expect(actions.skip).toEqual({ dueOn: "2026-11-23" });
    // It isn't due until next week
    expect(actions.putOff).toBeNull();
  });

  it("doesn't skip a chore twice the same day", () => {
    const skippedToday = { ...weekly, dueOn: "2026-11-16", lastCompletion: entry(today, true) };
    expect(choreActions(skippedToday, today).skip).toBeNull();
  });

  it("never skips a one-off chore, and offers nothing once it's done", () => {
    const once: Chore = { ...weekly, repeat: null };
    expect(choreActions(once, today)).toEqual({
      markDone: { dueOn: today },
      skip: null,
      putOff: { dueOn: "2026-11-10" },
    });
    const done = { ...once, done: true, lastCompletion: entry(today, false) };
    expect(choreActions(done, today)).toEqual({ markDone: null, skip: null, putOff: null });
  });

  it("puts off a late chore to tomorrow, not to a day after its due date", () => {
    const late = { ...weekly, dueOn: "2026-11-02" };
    expect(choreActions(late, today).putOff).toEqual({ dueOn: "2026-11-10" });
  });
});

describe("what the toast says", () => {
  it("says when a chore is next due, the same way after marking it done and skipping it", () => {
    expect(actionToast(weekly, "markDone", today)).toEqual({
      message: "Bins out is done",
      detail: "Next due Mon 16 Nov",
    });
    expect(actionToast(weekly, "skip", today)).toEqual({
      message: "Bins out skipped",
      detail: "Next due Mon 16 Nov",
    });
  });

  it("names tomorrow as well as the date", () => {
    const daily: Chore = { ...weekly, repeat: { kind: "rolling", every: 1, unit: "day" } };
    expect(actionToast(daily, "markDone", today)?.detail).toBe("Next due tomorrow, Tue 10 Nov");
  });
});

const at = (instant: string) => Temporal.Instant.from(instant);

describe("taking back the newest entry in a chore's history", () => {
  const history = [entry(today, false, "2026-11-09T08:00:00Z"), entry("2026-11-02", false)];

  it("is offered for a day after it was made", () => {
    expect(canUndoNewest(history, at("2026-11-09T08:00:01Z"))).toBe(true);
    expect(canUndoNewest(history, at("2026-11-10T07:59:59Z"))).toBe(true);
  });

  it("stands once a day has passed", () => {
    expect(canUndoNewest(history, at("2026-11-10T08:00:00Z"))).toBe(false);
  });
});

describe("when the sheet says a chore was last done", () => {
  const last = (lastCompletion: Chore["lastCompletion"]) => ({ lastCompletion });

  it("looks past a skip to the last time someone did it", () => {
    const skipped = entry(today, true);
    const history = [skipped, entry("2026-11-02", true), entry("2026-10-26", false)];
    expect(lastDoneLabel(last(skipped), history, today)).toBe("Mon 26 Oct");
  });

  it("doesn't claim a skipped chore was never done before its history has loaded", () => {
    expect(lastDoneLabel(last(entry(today, true)), undefined, today)).toBe("Skipped last time");
  });

  it("says not yet when nobody has done it", () => {
    const skipped = entry(today, true);
    expect(lastDoneLabel(last(null), undefined, today)).toBe("Not yet");
    expect(lastDoneLabel(last(skipped), [skipped], today)).toBe("Not yet");
  });

  it("starts with a capital", () => {
    expect(lastDoneLabel(last(entry(today, false)), undefined, today)).toBe("Today");
  });
});

describe("what stands in for Mark done", () => {
  it("dates a one-off chore by the day it was done, not today", () => {
    const once: Chore = { ...weekly, repeat: null, done: true };
    expect(doneNote({ ...once, lastCompletion: entry("2026-11-07", false) }, today)).toEqual({
      title: "Done 2 days ago",
    });
    expect(doneNote({ ...once, lastCompletion: entry(today, false) }, today).title).toBe(
      "Done today",
    );
  });

  it("says a repeating chore done today needn't be marked again", () => {
    expect(doneNote({ ...weekly, lastCompletion: entry(today, false) }, today)).toEqual({
      title: "Done today",
      detail: "Marking it again changes nothing",
    });
  });
});
