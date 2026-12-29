import { describe, expect, it } from "vitest";

import type { Chore, ChoreDetail } from "./chores.api.ts";
import { choreSheet } from "./chore-sheet.ts";

// Monday 9 November 2026, in London (GMT in November)
const today = "2026-11-09";
const now = Temporal.Instant.from("2026-11-09T12:00:00Z");
const viewer = { id: "me", name: "Alex Doe", image: null };
const sam = { id: "sam", name: "Sam Lee", image: null };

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

type Completion = ChoreDetail["history"][number];

const entry = (
  completedOn: string,
  skipped: boolean,
  { createdAt = `${completedOn}T08:00:00Z`, completedBy = null as Completion["completedBy"] } = {},
): Completion => ({ id: crypto.randomUUID(), completedBy, completedOn, skipped, createdAt });

const sheet = (chore: Chore, history?: readonly Completion[], at = now) =>
  choreSheet(chore, { history, viewerId: viewer.id, today, now: at, timeZone: "Europe/London" });

describe("the Due tile", () => {
  it("reads a late chore's lateness in red", () => {
    expect(sheet({ ...weekly, dueOn: "2026-11-06" }).facts.due).toEqual({
      text: "3 days late",
      late: true,
    });
  });

  it("reads Today for a chore due today", () => {
    expect(sheet(weekly).facts.due).toEqual({ text: "Today", late: false });
  });

  it("reads Done for a done chore, and No date for one without a date", () => {
    const once: Chore = { ...weekly, repeat: null };
    expect(sheet({ ...once, done: true, lastCompletion: entry(today, false) }).facts.due).toEqual({
      text: "Done",
      late: false,
    });
    expect(sheet({ ...once, dueOn: null }).facts.due).toEqual({ text: "No date", late: false });
  });
});

describe("the other tiles", () => {
  it("say how it repeats, or Once", () => {
    expect(sheet(weekly).facts.repeat).toBe("Every week");
    expect(sheet({ ...weekly, repeat: null }).facts.repeat).toBe("Once");
  });

  it("say who it's for", () => {
    expect(sheet(weekly).facts.assignee).toBe("Anyone");
    expect(sheet({ ...weekly, assignee: viewer }).facts.assignee).toBe("You");
    expect(sheet({ ...weekly, assignee: sam }).facts.assignee).toBe("Sam");
  });
});

describe("when the sheet says a chore was last done", () => {
  it("looks past a skip to the last time someone did it", () => {
    const skipped = entry(today, true);
    const history = [skipped, entry("2026-11-02", true), entry("2026-10-26", false)];
    expect(sheet({ ...weekly, lastCompletion: skipped }, history).facts.lastDone).toBe(
      "Mon 26 Oct",
    );
  });

  it("doesn't claim a skipped chore was never done before its history has loaded", () => {
    expect(sheet({ ...weekly, lastCompletion: entry(today, true) }).facts.lastDone).toBe(
      "Skipped last time",
    );
  });

  it("says not yet when nobody has done it", () => {
    const skipped = entry(today, true);
    expect(sheet(weekly).facts.lastDone).toBe("Not yet");
    expect(sheet({ ...weekly, lastCompletion: skipped }, [skipped]).facts.lastDone).toBe("Not yet");
  });

  it("starts with a capital", () => {
    expect(sheet({ ...weekly, lastCompletion: entry(today, false) }).facts.lastDone).toBe("Today");
  });
});

describe("a held chore", () => {
  // Away from Sat 14 Nov until Sun 22 Nov: the chore comes back Mon 23 Nov
  const held: Chore = { ...weekly, dueOn: "2026-11-23", held: true, heldFrom: "2026-11-14" };

  it("says whose return it waits for", () => {
    expect(sheet({ ...held, assignee: viewer }).held).toBe(
      "Waits until you're back. Anyone at home can still do it.",
    );
    expect(sheet(held).held).toBe("Waits until you're all back. Anyone at home can still do it.");
  });

  it("says nothing once it's done, or when it has no date", () => {
    expect(sheet(weekly).held).toBeNull();
    expect(sheet({ ...held, repeat: null, done: true }).held).toBeNull();
    expect(sheet({ ...held, repeat: null, dueOn: null }).held).toBeNull();
  });

  it("names the return on Mark done only when the next date is the day home", () => {
    expect(sheet({ ...held, assignee: sam }).primary).toEqual({
      kind: "markDone",
      sub: "Next due Mon 23 Nov, when Sam's back",
    });
    // Before the trip, a date before it isn't held
    expect(sheet({ ...held, heldFrom: "2026-11-20" }).primary).toEqual({
      kind: "markDone",
      sub: "Next due Mon 16 Nov",
    });
  });
});

describe("Mark done, or what stands in for it", () => {
  it("says when a repeating chore is next due, and nothing for a one-off one", () => {
    expect(sheet(weekly).primary).toEqual({ kind: "markDone", sub: "Next due Mon 16 Nov" });
    expect(sheet({ ...weekly, repeat: null, dueOn: null }).primary).toEqual({
      kind: "markDone",
      sub: null,
    });
  });

  it("dates a done one-off chore by the day it was done, not today", () => {
    const once: Chore = { ...weekly, repeat: null, done: true };
    expect(sheet({ ...once, lastCompletion: entry("2026-11-07", false) }).primary).toEqual({
      kind: "done",
      title: "Done 2 days ago",
    });
    expect(sheet({ ...once, lastCompletion: entry(today, false) }).primary).toEqual({
      kind: "done",
      title: "Done today",
    });
  });

  it("says a repeating chore done today needn't be marked again", () => {
    const doneToday = { ...weekly, dueOn: "2026-11-16", lastCompletion: entry(today, false) };
    expect(sheet(doneToday).primary).toEqual({
      kind: "done",
      title: "Done today",
      detail: "Marking it again changes nothing",
    });
  });
});

describe("a chore done where it's already tomorrow", () => {
  it.each([
    [false, "Done already"],
    [true, "Skipped already"],
  ])("isn't said to be done today (skipped: %s)", (skipped, title) => {
    const ahead = { ...weekly, dueOn: "2026-11-17", lastCompletion: entry("2026-11-10", skipped) };
    expect(sheet(ahead).primary).toEqual({
      kind: "done",
      title,
      detail: "On Tue 10 Nov, where it's a day ahead",
    });
  });
});

describe("Skip this time and Put off", () => {
  it("offers both for a repeating chore due today, explaining each", () => {
    const view = sheet(weekly);
    expect(view.others).toEqual([
      { action: "skip", title: "Skip this time", sub: "Next due Mon 16 Nov" },
      { action: "putOff", title: "Put off", sub: "Due tomorrow" },
    ]);
    expect(view.explainer).toBe(
      "Skip moves it on to its next time and says so in the history. Put off only changes the date.",
    );
  });

  it("offers only Put off for a late one-off chore", () => {
    const view = sheet({ ...weekly, repeat: null, dueOn: "2026-11-06" });
    expect(view.others).toEqual([{ action: "putOff", title: "Put off", sub: "Due tomorrow" }]);
    expect(view.explainer).toBe("Put off only changes the date.");
  });

  it("doesn't offer Skip for a chore skipped today already", () => {
    const skippedToday = { ...weekly, dueOn: "2026-11-16", lastCompletion: entry(today, true) };
    const view = sheet(skippedToday);
    expect(view.others).toEqual([]);
    expect(view.explainer).toBeNull();
  });

  it("explains Skip alone when only Skip is offered", () => {
    const doneToday = { ...weekly, dueOn: "2026-11-16", lastCompletion: entry(today, false) };
    expect(sheet(doneToday).explainer).toBe(
      "Skip moves it on to its next time and says so in the history.",
    );
  });
});

describe("the history", () => {
  it("is null while it loads", () => {
    expect(sheet(weekly).history).toBeNull();
  });

  it("says who did it or skipped it, and when, in the given time zone", () => {
    const history = [
      entry(today, false, {
        createdAt: "2026-11-09T08:14:00Z",
        completedBy: { id: viewer.id, name: viewer.name },
      }),
      entry("2026-11-08", true, {
        createdAt: "2026-11-08T19:02:00Z",
        completedBy: { id: sam.id, name: sam.name },
      }),
      entry("2026-11-07", false, { createdAt: "2026-11-07T10:30:00Z" }),
    ];
    expect(sheet(weekly, history).history).toEqual([
      expect.objectContaining({
        person: { name: "Alex Doe" },
        line: "You marked it done.",
        when: "Today, 08:14",
      }),
      expect.objectContaining({
        person: { name: "Sam Lee" },
        line: "Sam skipped it.",
        when: "Yesterday, 19:02",
      }),
      expect.objectContaining({
        person: null,
        line: "Someone who left marked it done.",
        when: "Sat 7 Nov, 10:30",
      }),
    ]);
  });

  it("reads times in the time zone it's given", () => {
    const history = [entry(today, false, { createdAt: "2026-11-09T08:14:00Z" })];
    const view = choreSheet(weekly, {
      history,
      viewerId: viewer.id,
      today,
      now,
      timeZone: "Asia/Tokyo",
    });
    expect(view.history?.[0]?.when).toBe("Today, 17:14");
  });

  it("lets only the newest line be taken back, and only for a day", () => {
    const history = [
      entry(today, false, { createdAt: "2026-11-09T08:00:00Z" }),
      entry("2026-11-08", false, { createdAt: "2026-11-08T20:00:00Z" }),
    ];
    const undoable = (at: string) =>
      sheet(weekly, history, Temporal.Instant.from(at)).history?.map((line) => line.undoable);
    expect(undoable("2026-11-09T08:00:01Z")).toEqual([true, false]);
    expect(undoable("2026-11-10T07:59:59Z")).toEqual([true, false]);
    expect(undoable("2026-11-10T08:00:00Z")).toEqual([false, false]);
  });
});
