import { describe, expect, it } from "vitest";

import { draftOf } from "../../lib/repeat-and-due.ts";
import { weeklyAround } from "../../lib/repeat-rules.ts";

import {
  draftOnDay,
  keptDraft,
  newDraft,
  openedDraft,
  unfinishedWords,
  type AddDraft,
} from "./add-draft.ts";

const SATURDAY = "2027-01-02";
const SUNDAY = "2027-01-03";
const MONDAY = "2027-01-04";

const fresh = newDraft("today", SATURDAY);
const due = (dueOn: string | null) => draftOf({ repeat: null, dueOn });

const dueAfterSaturday = (dueOn: string | null) =>
  draftOnDay({ ...fresh, todo: { ...fresh.todo, when: due(dueOn) } }, SUNDAY).todo.when.dueOn;

it("starts a chore today, and a to-do today only from Today", () => {
  expect([fresh.chore.when.dueOn, fresh.todo.when.dueOn]).toEqual([SATURDAY, SATURDAY]);
  const fromTodos = newDraft("todos", SATURDAY);
  expect([fromTodos.kind, fromTodos.todo.when.dueOn]).toEqual(["todo", null]);
});

describe("what's unfinished", () => {
  it("is nothing until something is written or changed", () => {
    expect(unfinishedWords(fresh)).toBeNull();
    expect(unfinishedWords({ ...fresh, text: "  " })).toBeNull();
    expect(unfinishedWords({ ...fresh, kind: "chore" })).toBeNull();
  });

  it("is the words, or the kind when only details were set", () => {
    expect(unfinishedWords({ ...fresh, text: " candles " })).toBe("candles");
    const theirs = { ...fresh.chore, assigneeId: "noor" };
    expect(unfinishedWords({ ...fresh, kind: "chore", chore: theirs })).toBe("New chore");
    const noted = { ...fresh.todo, notes: "before five" };
    expect(unfinishedWords({ ...fresh, kind: "todo", todo: noted })).toBe("New to-do");
    const later = { ...fresh.todo, when: due(MONDAY) };
    expect(unfinishedWords({ ...fresh, kind: "todo", todo: later })).toBe("New to-do");
  });

  it("is the words of a question that wasn't answered", () => {
    const asked = { ...fresh, text: "", asked: "8 tomatoes" };
    expect(unfinishedWords(asked)).toBe("8 tomatoes");
    expect(keptDraft(asked)).toMatchObject({ text: "8 tomatoes", asked: "" });
    expect(keptDraft({ ...asked, text: "leeks" })).toMatchObject({ text: "leeks", asked: "" });
  });
});

describe("opening the sheet", () => {
  it("keeps what's unfinished, from whichever page it was started", () => {
    const words: AddDraft = { ...fresh, text: "candles" };
    expect(openedDraft(words, "chores", SATURDAY)).toBe(words);
    const noted: AddDraft = { ...fresh, kind: "todo", todo: { ...fresh.todo, notes: "note" } };
    expect(openedDraft(noted, "chores", SATURDAY)).toBe(noted);
  });

  it("starts over for the page it's on when nothing is, or it was dropped", () => {
    expect(openedDraft(fresh, "chores", SATURDAY)).toEqual(newDraft("chores", SATURDAY));
    const dropped = { ...fresh, text: "candles", over: true };
    expect(unfinishedWords(dropped)).toBeNull();
    expect(openedDraft(dropped, "today", SATURDAY)).toEqual(fresh);
  });
});

describe("a draft kept until another day", () => {
  it("moves the dates that passed, and is still untouched", () => {
    const next = draftOnDay(fresh, SUNDAY);
    expect([next.chore.when.dueOn, next.todo.when.dueOn]).toEqual([SUNDAY, SUNDAY]);
    expect(unfinishedWords({ ...next, kind: "chore" })).toBeNull();
  });

  it("leaves a later date, no date and one picked in the past as they are", () => {
    expect(dueAfterSaturday(MONDAY)).toBe(MONDAY);
    expect(dueAfterSaturday(null)).toBeNull();
    expect(dueAfterSaturday("2026-12-30")).toBe("2026-12-30");
  });

  it("moves a chore on set days to the next of them", () => {
    const when = draftOf({ repeat: weeklyAround(SATURDAY), dueOn: SATURDAY });
    const next = draftOnDay({ ...fresh, chore: { ...fresh.chore, when } }, SUNDAY);
    expect(next.chore.when.dueOn).toBe("2027-01-09");
  });
});
