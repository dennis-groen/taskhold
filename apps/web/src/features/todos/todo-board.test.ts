import { describe, expect, it } from "vitest";

import { openTodoCount, todoBoard, todoDue } from "./todo-board.ts";
import type { Todo } from "./todos.api.ts";

// Monday 9 November 2026
const today = "2026-11-09";
const none: ReadonlySet<string> = new Set();

function todo(fields: Partial<Todo> & { id: string }): Todo {
  return {
    name: fields.id,
    notes: null,
    dueOn: null,
    done: false,
    doneAt: null,
    createdAt: "2026-11-01T09:00:00.000Z",
    ...fields,
  };
}

const late = todo({ id: "late", dueOn: "2026-11-06" });
const dueToday = todo({ id: "today", dueOn: today });
const thisWeek = todo({ id: "week", dueOn: "2026-11-12" });
const later = todo({ id: "later", dueOn: "2026-11-19" });
const undated = todo({ id: "anytime" });
const finished = todo({ id: "finished", done: true, doneAt: "2026-11-08T10:00:00.000Z" });

const ids = (todos: readonly Todo[]) => todos.map((each) => each.id);
const dueOn = (date: string) => todoDue(todo({ id: "due", dueOn: date }), today);

describe("the sections on the To-dos page", () => {
  it("fills each group by how far off a to-do is due, and splits now from later at Today", () => {
    const board = todoBoard([undated, later, thisWeek, dueToday, late], today, none);

    expect(board.now.map((section) => [section.label, ids(section.todos)])).toEqual([
      ["Overdue", ["late"]],
      ["Today", ["today"]],
    ]);
    expect(board.later.map((section) => [section.label, ids(section.todos)])).toEqual([
      ["This week", ["week"]],
      ["Later", ["later"]],
      ["No date", ["anytime"]],
    ]);
  });

  it("leaves out empty groups", () => {
    const board = todoBoard([thisWeek], today, none);

    expect(board.now).toEqual([]);
    expect(board.later.map((section) => section.group)).toEqual(["week"]);
  });

  it("keeps to-dos in the order they came", () => {
    const first = todo({ id: "first", dueOn: "2026-11-11" });
    const second = todo({ id: "second", dueOn: "2026-11-10" });

    expect(ids(todoBoard([first, second], today, none).later[0]?.todos ?? [])).toEqual([
      "first",
      "second",
    ]);
  });
});

describe("a to-do settling after a tick", () => {
  it("stays in its open section when just ticked, without being counted as left", () => {
    const ticked = { ...dueToday, done: true };
    const board = todoBoard(
      [ticked, todo({ id: "other", dueOn: today })],
      today,
      new Set(["today"]),
    );

    expect(ids(board.now[0]?.todos ?? [])).toEqual(["today", "other"]);
    expect(board.now[0]?.count).toBe("1 left");
    expect(board.done).toEqual([]);
    expect(board.counts.open).toBe(1);
  });

  it("is left out of the done ones when just unticked", () => {
    const board = todoBoard([{ ...thisWeek, done: false }], today, new Set(["week"]));

    expect(board.done).toEqual([]);
    expect(ids(board.later[0]?.todos ?? [])).toEqual(["week"]);
  });

  it("joins the done ones once it has settled", () => {
    expect(ids(todoBoard([finished], today, none).done)).toEqual(["finished"]);
  });
});

describe("the count beside a section's heading", () => {
  it("says what's left today, and All done once everything due is ticked", () => {
    const another = todo({ id: "another", dueOn: today });
    const ticked = todo({ id: "ticked", dueOn: today, done: true });
    const board = todoBoard([dueToday, another, ticked], today, new Set(["ticked"]));

    expect(board.now[0]).toMatchObject({ count: "2 left", late: false });
    expect(
      todoBoard([{ ...dueToday, done: true }], today, new Set(["today"])).now[0],
    ).toMatchObject({ count: "All done", late: false });
  });

  it("gives the overdue number in the alert tone", () => {
    const alsoLate = todo({ id: "also-late", dueOn: "2026-11-01" });

    expect(todoBoard([late, alsoLate], today, none).now[0]).toMatchObject({
      group: "overdue",
      count: 2,
      late: true,
    });
  });

  it("counts every to-do in a group not due yet", () => {
    const ticked = { ...thisWeek, id: "ticked", done: true };
    const board = todoBoard([thisWeek, ticked], today, new Set(["ticked"]));

    expect(board.later[0]).toMatchObject({ count: 2, late: false });
  });
});

describe("the header counts", () => {
  it("counts the open, overdue and done to-dos", () => {
    const board = todoBoard([late, dueToday, undated, finished], today, none);

    expect(board.counts).toEqual({ open: 3, overdue: 1, done: 1 });
  });
});

describe("what the main column says when nothing is due now", () => {
  it("asks for a first to-do when there are none", () => {
    expect(todoBoard([], today, none).empty).toEqual({
      says: "Nothing here yet. Jot down something you need to do, like Renew passport.",
      anyTodos: false,
    });
  });

  it("says nothing is due today when some are due later", () => {
    expect(todoBoard([thisWeek, finished], today, none).empty).toEqual({
      says: "Nothing due today.",
      anyTodos: true,
    });
  });

  it("says nothing is left when every to-do is done", () => {
    expect(todoBoard([finished], today, none).empty).toEqual({
      says: "Nothing left to do.",
      anyTodos: true,
    });
  });

  it("says nothing while anything is due now", () => {
    expect(todoBoard([dueToday], today, none).empty).toBeNull();
    expect(todoBoard([late], today, none).empty).toBeNull();
  });
});

describe("when a to-do is due, as its row and sheet say it", () => {
  it("says yesterday, in the late tone", () => {
    expect(dueOn("2026-11-08")).toEqual({
      row: "Yesterday",
      line: "Was due yesterday",
      late: true,
    });
  });

  it("says how many days late", () => {
    expect(dueOn("2026-11-06")).toEqual({ row: "3 days late", line: "3 days late", late: true });
  });

  it("leaves today to the row's group", () => {
    expect(dueOn(today)).toEqual({ row: null, line: "Due today", late: false });
  });

  it("says tomorrow", () => {
    expect(dueOn("2026-11-10")).toEqual({ row: "Tomorrow", line: "Due tomorrow", late: false });
  });

  it("gives the date further off", () => {
    expect(dueOn("2026-11-21")).toEqual({
      row: "Sat 21 Nov",
      line: "Due Sat 21 Nov",
      late: false,
    });
  });

  it("keeps the sheet's line for a done one, but not the row's or the late tone", () => {
    expect(todoDue({ ...late, done: true }, today)).toEqual({
      row: null,
      line: "3 days late",
      late: false,
    });
  });

  it("says nothing for an undated one", () => {
    expect(todoDue(undated, today)).toEqual({ row: null, line: null, late: false });
  });
});

describe("the open to-dos", () => {
  it("counts the ones not done", () => {
    expect(openTodoCount([late, finished, undated])).toBe(2);
    expect(openTodoCount([])).toBe(0);
  });
});
