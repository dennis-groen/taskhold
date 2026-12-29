// What ticking, skipping, taking back and editing do to a to-do, without the database. todos.test.ts
// covers the routes that apply them; the web app shows the same results before the API answers.
import { describe, expect, it } from "vitest";

import {
  actionsOn,
  edit,
  skipTime,
  takeBack,
  tick,
  type TodoMove,
  type TodoState,
} from "./todo-moves.ts";

const date = (text: string) => Temporal.PlainDate.from(text);
const today = date("2026-11-09");
const now = Temporal.Instant.from("2026-11-09T10:00:00Z");
const weekly = { kind: "rolling", every: 1, unit: "week" } as const;

/** The defaults are a weekly to-do due today, never done */
function todo(overrides: Partial<TodoState> = {}): TodoState {
  return {
    repeat: weekly,
    dueOn: today,
    doneAt: null,
    lastDoneOn: null,
    lastMove: null,
    ...overrides,
  };
}

const oneOff = (overrides: Partial<TodoState> = {}) => todo({ repeat: null, ...overrides });

describe("tick", () => {
  it("moves a repeating to-do on and remembers what the tick changed", () => {
    const before = todo({ dueOn: date("2026-11-05"), lastDoneOn: date("2026-10-29") });
    expect(tick(before, today, now)).toEqual({
      ...before,
      dueOn: date("2026-11-16"),
      lastDoneOn: today,
      lastMove: {
        on: today,
        at: now,
        skipped: false,
        dueOn: date("2026-11-05"),
        lastDoneOn: date("2026-10-29"),
      },
    });
  });
});

const ticked = (on: string, overrides: Partial<TodoMove> = {}): TodoMove => ({
  on: date(on),
  at: now,
  skipped: false,
  dueOn: date("2026-11-02"),
  lastDoneOn: null,
  ...overrides,
});
const skipped = (on: string) => ticked(on, { skipped: true });

describe("tick", () => {
  it("counts a double tap once", () => {
    const once = tick(todo(), today, now);
    expect(once).not.toBeNull();
    expect(tick(once ?? todo(), today, now)).toBeNull();
  });

  it("ticks one skipped earlier the same day: someone may do it after all", () => {
    const skippedToday = todo({ dueOn: date("2026-11-16"), lastMove: skipped("2026-11-09") });
    expect(tick(skippedToday, today, now)).toMatchObject({
      dueOn: date("2026-11-16"),
      lastDoneOn: today,
      lastMove: { skipped: false, dueOn: date("2026-11-16") },
    });
  });

  it("leaves one moved on a later day, by a tick or skip, where that put it", () => {
    for (const move of [ticked("2026-11-10"), skipped("2026-11-10")]) {
      expect(tick(todo({ dueOn: date("2026-11-17"), lastMove: move }), today, now)).toBeNull();
    }
  });

  it("marks a one-off done, and one done already stays as it was", () => {
    expect(tick(oneOff(), today, now)).toEqual(oneOff({ doneAt: now }));
    const earlier = Temporal.Instant.from("2026-11-01T10:00:00Z");
    expect(tick(oneOff({ doneAt: earlier }), today, now)).toBeNull();
  });

  it("marks done one made a one-off on another device, though it was ticked as repeating", () => {
    const madeOneOff = oneOff({ lastDoneOn: null, lastMove: null });
    expect(tick(madeOneOff, today, now)?.doneAt).toEqual(now);
  });

  it("ticks again once its date was set back to the day of a tick", () => {
    expect(tick(todo({ lastDoneOn: today }), today, now)).toMatchObject({
      dueOn: date("2026-11-16"),
    });
    expect(tick(todo({ dueOn: date("2026-11-10"), lastDoneOn: today }), today, now)).toBeNull();
  });
});

describe("skipTime", () => {
  it("moves it on without counting it as done, remembering the skip", () => {
    const before = todo({ lastDoneOn: date("2026-11-02") });
    expect(skipTime(before, today, now)).toEqual({
      kind: "moved",
      todo: {
        ...before,
        dueOn: date("2026-11-16"),
        lastMove: {
          on: today,
          at: now,
          skipped: true,
          dueOn: today,
          lastDoneOn: date("2026-11-02"),
        },
      },
    });
  });

  it("can't skip a one-off", () => {
    expect(skipTime(oneOff(), today, now)).toEqual({ kind: "not-repeating" });
  });

  it("skips once a day, and not after a move on a later day", () => {
    const once = skipTime(todo(), today, now);
    expect(once.kind === "moved" && skipTime(once.todo, today, now)).toEqual({
      kind: "unchanged",
    });
    const later = todo({ dueOn: date("2026-11-17"), lastMove: ticked("2026-11-10") });
    expect(skipTime(later, today, now)).toEqual({ kind: "unchanged" });
  });

  it("skips one ticked today", () => {
    const tickedToday = todo({ dueOn: date("2026-11-16"), lastMove: ticked("2026-11-09") });
    expect(skipTime(tickedToday, today, now)).toMatchObject({
      todo: { dueOn: date("2026-11-23") },
    });
  });
});

describe("takeBack", () => {
  const before = todo({ dueOn: date("2026-11-02"), lastDoneOn: date("2026-10-26") });
  const after = tick(before, today, now) ?? before;

  it("puts back exactly what the tick changed", () => {
    expect(takeBack(after, { on: today, skipped: false })).toEqual(before);
  });

  it("leaves a different move, or none, where it is", () => {
    expect(takeBack(after, { on: today, skipped: true })).toBeNull();
    expect(takeBack(after, { on: date("2026-11-08"), skipped: false })).toBeNull();
    expect(takeBack(before, { on: today, skipped: false })).toBeNull();
  });
});

describe("actionsOn", () => {
  it("offers a tick, a skip and a put-off, with the date each leads to", () => {
    expect(actionsOn(todo({ dueOn: date("2026-11-05") }), today)).toEqual({
      complete: date("2026-11-16"),
      skip: date("2026-11-16"),
      putOff: date("2026-11-10"),
    });
  });

  it("offers no put-off before it's due", () => {
    expect(actionsOn(todo({ dueOn: date("2026-11-10") }), today).putOff).toBeNull();
  });

  it("offers only a put-off for a one-off that's due, and nothing once it's done", () => {
    expect(actionsOn(oneOff(), today)).toEqual({
      complete: null,
      skip: null,
      putOff: date("2026-11-10"),
    });
    expect(actionsOn(oneOff({ doneAt: now }), today)).toEqual({
      complete: null,
      skip: null,
      putOff: null,
    });
  });

  it("offers no tick or skip after a move on a later day", () => {
    const later = todo({ dueOn: date("2026-11-17"), lastMove: skipped("2026-11-10") });
    expect(actionsOn(later, today)).toMatchObject({ complete: null, skip: null });
  });

  it("offers no second tick or skip the same day", () => {
    const tickedToday = todo({ dueOn: date("2026-11-16"), lastMove: ticked("2026-11-09") });
    expect(actionsOn(tickedToday, today)).toMatchObject({
      complete: null,
      skip: date("2026-11-23"),
    });
    const skippedToday = todo({ dueOn: date("2026-11-16"), lastMove: skipped("2026-11-09") });
    expect(actionsOn(skippedToday, today)).toMatchObject({
      complete: date("2026-11-16"),
      skip: null,
    });
  });
});

describe("edit", () => {
  const tomorrow = date("2026-11-10");
  const after = tick(todo(), today, now) ?? todo();

  it("puts it off while it's still due on the day the put-off saw", () => {
    expect(edit(todo(), { dueOn: tomorrow, ifDueOn: today }, today, now)).toEqual(
      todo({ dueOn: tomorrow }),
    );
    expect(
      edit(todo({ dueOn: tomorrow }), { dueOn: tomorrow, ifDueOn: today }, today, now),
    ).toBeNull();
  });

  it("takes back a put-off, unless a tick came between", () => {
    const putOff = todo({ dueOn: tomorrow });
    expect(edit(putOff, { dueOn: today, ifDueOn: tomorrow }, today, now)).toEqual(todo());
    // The tick led to the very date the put-off did
    const tickedTo = todo({ dueOn: tomorrow, lastMove: ticked("2026-11-09", { dueOn: today }) });
    expect(edit(tickedTo, { dueOn: today, ifDueOn: tomorrow }, today, now)).toBeNull();
    // Forward from there is no Undo, so it goes through
    expect(
      edit(tickedTo, { dueOn: date("2026-11-11"), ifDueOn: tomorrow }, today, now),
    ).toMatchObject({
      dueOn: date("2026-11-11"),
      lastMove: null,
    });
  });

  it("drops the Undo of a tick when its rule or date changes, but keeps when it was last done", () => {
    for (const changes of [{ repeat: { ...weekly, every: 2 } }, { dueOn: tomorrow }]) {
      expect(edit(after, changes, today, now)).toMatchObject({ lastDoneOn: today, lastMove: null });
    }
    expect(edit(after, {}, today, now)).toEqual(after);
  });

  it("forgets when it was last done, and its latest move, once it stops repeating", () => {
    expect(edit(after, { repeat: null }, today, now)).toEqual(
      oneOff({ dueOn: after.dueOn, lastDoneOn: null, lastMove: null }),
    );
  });

  it("opens a done one-off made to repeat", () => {
    expect(edit(oneOff({ doneAt: now }), { repeat: weekly }, today, now)).toEqual(todo());
  });

  it("marks a one-off done and not done", () => {
    const later = Temporal.Instant.from("2026-11-09T12:00:00Z");
    expect(edit(oneOff(), { done: true }, today, later)).toEqual(oneOff({ doneAt: later }));
    expect(edit(oneOff({ doneAt: now }), { done: false }, today, later)).toEqual(oneOff());
  });

  it("ticks a repeating one from an older app, unless a tick on a later day came first", () => {
    expect(edit(todo(), { done: true }, today, now)).toEqual(after);
    const tickedLater = todo({ dueOn: date("2026-11-17"), lastMove: ticked("2026-11-10") });
    expect(edit(tickedLater, { done: true }, today, now)).toEqual(tickedLater);
  });

  it("ticks one from an older app though it was skipped on a later day", () => {
    const skippedLater = todo({ dueOn: date("2026-11-17"), lastMove: skipped("2026-11-10") });
    expect(edit(skippedLater, { done: true }, today, now)).toMatchObject({
      lastDoneOn: today,
      lastMove: { on: today, skipped: false },
    });
  });

  it("unticks from an older app by taking back a tick, never a skip", () => {
    expect(edit(after, { done: false }, today, now)).toEqual(todo());
    const skippedToday = skipTime(todo(), today, now);
    if (skippedToday.kind !== "moved") throw new Error("Expected a skip");
    expect(edit(skippedToday.todo, { done: false }, today, now)).toEqual(skippedToday.todo);
  });

  it("keeps a one-off done through an edit that doesn't say", () => {
    expect(edit(oneOff({ doneAt: now }), {}, today, now)).toEqual(oneOff({ doneAt: now }));
  });

  it("changes nothing when an older app unticks one with nothing to take back", () => {
    expect(edit(todo(), { done: false }, today, now)).toEqual(todo());
  });

  it("puts off nothing without a due date", () => {
    expect(
      edit(oneOff({ dueOn: null }), { dueOn: tomorrow, ifDueOn: today }, today, now),
    ).toBeNull();
  });

  it("lets a put-off to the date it's due already through after a tick", () => {
    const tickedTo = todo({ dueOn: tomorrow, lastMove: ticked("2026-11-09", { dueOn: today }) });
    expect(edit(tickedTo, { dueOn: tomorrow, ifDueOn: tomorrow }, today, now)).toEqual({
      ...tickedTo,
      lastMove: null,
    });
  });

  it("is never done while it repeats", () => {
    expect(edit(todo({ doneAt: now }), {}, today, now)?.doneAt).toBeNull();
  });

  it("ticks again once its date is set back to the day of a tick", () => {
    const back = edit(after, { dueOn: today }, today, now) ?? after;
    expect(back).toEqual(todo({ lastDoneOn: today }));
    expect(tick(back, today, now)?.dueOn).toEqual(date("2026-11-16"));
  });
});
