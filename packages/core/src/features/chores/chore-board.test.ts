import { describe, expect, it } from "vitest";

import {
  choreCounts,
  choreGroups,
  filterChores,
  overdueCount,
  washingLine,
} from "./chore-board.ts";
import type { Chore } from "./chores.api.ts";

const today = "2026-11-09";

function chore(fields: Partial<Chore> & { id: string }): Chore {
  return {
    name: fields.id,
    repeat: null,
    dueOn: null,
    assignee: null,
    notes: null,
    lastCompletion: null,
    done: false,
    held: false,
    heldFrom: null,
    ...fields,
  };
}

describe("the groups on the Chores page", () => {
  it("come out in page order, leaving out empty ones", () => {
    const groups = choreGroups(
      [
        chore({ id: "anytime" }),
        chore({ id: "later", dueOn: "2026-11-30" }),
        chore({ id: "sunday", dueOn: "2026-11-15" }),
        chore({ id: "late", dueOn: "2026-11-08" }),
        chore({ id: "held", dueOn: "2026-11-23", held: true, heldFrom: "2026-11-14" }),
      ],
      today,
    );
    expect(groups.map((group) => [group.kind, group.chores.map((c) => c.id)])).toEqual([
      ["overdue", ["late"]],
      ["week", ["sunday"]],
      ["later", ["later"]],
      ["waiting", ["held"]],
      ["anytime", ["anytime"]],
    ]);
  });

  it("puts a held chore only in Waiting, even when its day is today", () => {
    const groups = choreGroups(
      [chore({ id: "held", dueOn: today, held: true, heldFrom: "2026-11-05" })],
      today,
    );
    expect(groups.map((group) => group.kind)).toEqual(["waiting"]);
  });

  it("sorts each group soonest first", () => {
    const [week, later] = choreGroups(
      [
        chore({ id: "sat", dueOn: "2026-11-14" }),
        chore({ id: "january", dueOn: "2027-01-01" }),
        chore({ id: "december", dueOn: "2026-12-01" }),
        chore({ id: "tue", dueOn: "2026-11-10" }),
      ],
      today,
    );
    expect(week?.chores.map((c) => c.id)).toEqual(["tue", "sat"]);
    expect(later?.chores.map((c) => c.id)).toEqual(["december", "january"]);
  });

  it("says when held chores come back in Waiting's heading when they all share a day", () => {
    const back = { dueOn: "2026-11-23", held: true, heldFrom: "2026-11-14" };
    const [shared] = choreGroups([chore({ id: "a", ...back }), chore({ id: "b", ...back })], today);
    expect(shared).toMatchObject({
      label: "Waiting",
      heading: "Waiting · back Mon 23 Nov",
      ariaLabel: "Waiting, back Mon 23 Nov",
      backOn: "2026-11-23",
    });

    const [tomorrow] = choreGroups([chore({ id: "a", ...back, dueOn: "2026-11-10" })], today);
    expect(tomorrow?.heading).toBe("Waiting · back tomorrow");

    const [differ] = choreGroups(
      [chore({ id: "a", ...back }), chore({ id: "b", ...back, dueOn: "2026-11-30" })],
      today,
    );
    expect(differ).toMatchObject({ heading: "Waiting", ariaLabel: "Waiting", backOn: null });
  });

  it("names the other groups by their label alone", () => {
    const [overdue] = choreGroups([chore({ id: "late", dueOn: "2026-11-01" })], today);
    expect(overdue).toMatchObject({
      label: "Overdue",
      heading: "Overdue",
      ariaLabel: "Overdue",
      backOn: null,
    });
  });
});

describe("what the Chores page counts", () => {
  const sam = { id: "sam", name: "Sam Jones", image: null };
  const alex = { id: "alex", name: "Alex Lee", image: null };
  const chores = [
    chore({ id: "late", dueOn: "2026-11-07", assignee: sam }),
    chore({ id: "late-done", dueOn: "2026-11-07", done: true }),
    chore({ id: "today", dueOn: today, assignee: alex }),
    chore({ id: "today-done", dueOn: today, done: true, assignee: sam }),
    chore({ id: "week", dueOn: "2026-11-12", assignee: sam }),
    chore({ id: "later", dueOn: "2026-12-20" }),
    chore({ id: "anytime" }),
    chore({ id: "held", dueOn: today, held: true, heldFrom: "2026-11-05", assignee: sam }),
    chore({ id: "held-late", dueOn: "2026-11-01", held: true, heldFrom: "2026-10-30" }),
    chore({ id: "held-done", dueOn: "2026-11-23", held: true, done: true }),
  ];

  it("leaves out done chores, and counts held ones only as waiting", () => {
    expect(choreCounts(chores, today, sam.id)).toEqual({
      overdue: 1,
      today: 1,
      upcoming: 3,
      waiting: 2,
      mine: 2,
    });
  });

  it("counts only the viewer's chores as theirs", () => {
    expect(choreCounts(chores, today, alex.id).mine).toBe(1);
    expect(choreCounts(chores, today, "nobody").mine).toBe(0);
  });

  it("follows the filter: Mine counts and hangs only the viewer's, and keeps its own number", () => {
    const mine = filterChores(chores, "mine", { viewerId: sam.id, today });
    expect(choreCounts(mine, today, sam.id)).toEqual({
      overdue: 1,
      today: 0,
      upcoming: 1,
      waiting: 1,
      mine: 2,
    });
    expect(washingLine(mine, today).map((c) => c.id)).toEqual(["late", "week"]);
    expect(filterChores(chores, "all", { viewerId: sam.id, today })).toEqual(chores);
  });

  it("Mine takes in what the daily reminder counts as theirs: chores for anyone, once they're due", () => {
    const forAnyone = [
      chore({ id: "late", dueOn: "2026-11-07" }),
      chore({ id: "today", dueOn: today }),
      chore({ id: "tomorrow", dueOn: "2026-11-10" }),
      chore({ id: "anytime" }),
      chore({ id: "done", dueOn: today, done: true }),
      chore({ id: "held", dueOn: today, held: true, heldFrom: "2026-11-05" }),
      chore({ id: "alex", dueOn: today, assignee: alex }),
    ];
    const mine = filterChores(forAnyone, "mine", { viewerId: sam.id, today });
    expect(mine.map((c) => c.id)).toEqual(["late", "today"]);
    expect(choreCounts(forAnyone, today, sam.id).mine).toBe(2);
  });

  it("keeps a chore for anyone under Mine for the moment its row stays after ticking", () => {
    const ticked = [chore({ id: "today", dueOn: today, done: true })];
    const options = { viewerId: sam.id, today, settling: new Set(["today"]) };
    expect(filterChores(ticked, "mine", options)).toEqual(ticked);
  });

  it("gives the Chores tab's badge the header's overdue number", () => {
    expect(overdueCount(chores, today)).toBe(1);
    expect(overdueCount(chores, today)).toBe(choreCounts(chores, today, sam.id).overdue);
  });
});

describe("the washing line on the Chores header", () => {
  it("hangs what's due soonest first, without done or held chores", () => {
    const line = washingLine(
      [
        chore({ id: "anytime" }),
        chore({ id: "later", dueOn: "2026-12-20" }),
        chore({ id: "done", dueOn: today, done: true }),
        chore({ id: "today", dueOn: today }),
        chore({ id: "held", dueOn: today, held: true, heldFrom: "2026-11-05" }),
        chore({ id: "late", dueOn: "2026-11-07" }),
      ],
      today,
    );
    expect(line.map((c) => c.id)).toEqual(["late", "today", "later", "anytime"]);
  });
});
