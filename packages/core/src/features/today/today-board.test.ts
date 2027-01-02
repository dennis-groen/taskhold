import { describe, expect, it } from "vitest";

import {
  ticked,
  todayBoard,
  todayTasks,
  whatsLeft,
  type TodayChore,
  type TodayTodo,
} from "./today-board.ts";

const today = "2026-11-09";
const alex = { id: "alex", name: "Alex Smit" };
const noor = { id: "noor", name: "Noor Bakker" };
const weekly = { kind: "every", every: 1, unit: "week" };

function chore(fields: Partial<TodayChore> & { id: string }): TodayChore {
  return {
    name: fields.id,
    notes: null,
    dueOn: today,
    repeat: null,
    assignee: null,
    done: false,
    held: false,
    lastCompletion: null,
    ...fields,
  };
}

function todo(fields: Partial<TodayTodo> & { id: string }): TodayTodo {
  return {
    name: fields.id,
    notes: null,
    dueOn: today,
    repeat: null,
    done: false,
    doneAt: null,
    lastMove: null,
    ...fields,
  };
}

const doneBy = (person: typeof alex, completedOn = today, skipped = false) => ({
  completedOn,
  skipped,
  completedBy: person,
});

const tasksOf = (
  { chores = [], todos = [] }: { chores?: TodayChore[]; todos?: TodayTodo[] },
  alone = false,
) => todayTasks({ chores, todos }, { viewerId: alex.id, today, alone });

const boardOf = (things: Parameters<typeof tasksOf>[0]) => todayBoard(tasksOf(things));
const ids = (tasks: readonly { id: string }[]) => tasks.map(({ id }) => id);

describe("what's on Today", () => {
  it("is your chores, anyone's chores and your to-dos that are late or due", () => {
    const board = boardOf({
      chores: [
        chore({ id: "mine", assignee: alex }),
        chore({ id: "anyone" }),
        chore({ id: "noor", assignee: noor }),
        chore({ id: "no-date", dueOn: null }),
      ],
      todos: [todo({ id: "late", dueOn: "2026-11-07" }), todo({ id: "someday", dueOn: null })],
    });
    expect(ids(board.overdue)).toEqual(["late"]);
    expect(ids(board.today)).toEqual(["mine", "anyone"]);
    expect(board.counts).toEqual({ overdue: 1, today: 2, done: 0 });
  });

  it("leaves out chores that wait while people are away", () => {
    const board = boardOf({ chores: [chore({ id: "held", assignee: alex, held: true })] });
    expect(board.today).toEqual([]);
  });

  it("puts the longest late first, and chores before to-dos on the same day", () => {
    const board = boardOf({
      chores: [chore({ id: "chore-sat", dueOn: "2026-11-07" }), chore({ id: "chore-today" })],
      todos: [
        todo({ id: "todo-sat", dueOn: "2026-11-07" }),
        todo({ id: "todo-fri", dueOn: "2026-11-06" }),
        todo({ id: "todo-today" }),
      ],
    });
    expect(ids(board.overdue)).toEqual(["todo-fri", "chore-sat", "todo-sat"]);
    expect(ids(board.today)).toEqual(["chore-today", "todo-today"]);
  });
});

describe("what a row says", () => {
  it("names how late it is and whose it is", () => {
    const rows = tasksOf({
      chores: [
        chore({ id: "mine", assignee: alex, dueOn: "2026-11-08" }),
        chore({ id: "anyone", dueOn: "2026-11-07", notes: "Under the sink" }),
      ],
      todos: [todo({ id: "todo" })],
    });
    expect(rows.map(({ when, whose, hasNotes }) => [when, whose, hasNotes])).toEqual([
      ["Yesterday", "Your chore", false],
      ["2 days late", "Anyone's chore", true],
      [null, "Private to-do", false],
    ]);
  });

  it("just says Chore to someone living alone", () => {
    const [row] = tasksOf({ chores: [chore({ id: "bins", assignee: alex })] }, true);
    expect(row?.whose).toBe("Chore");
  });
});

describe("Done today", () => {
  it("holds what you did, and what others did of the chores you'd see here", () => {
    const board = boardOf({
      chores: [
        chore({ id: "by-noor", done: true, lastCompletion: doneBy(noor) }),
        chore({ id: "for-noor", assignee: noor, done: true, lastCompletion: doneBy(alex) }),
        chore({ id: "noors-own", assignee: noor, done: true, lastCompletion: doneBy(noor) }),
        chore({ id: "before", done: true, lastCompletion: doneBy(alex, "2026-11-08") }),
      ],
      todos: [todo({ id: "once", done: true, doneAt: "2026-11-09T12:00:00Z" })],
    });
    expect(board.done.map(({ id, whose, doneBy: by }) => [id, whose, by])).toEqual([
      ["by-noor", "Anyone's chore", "Noor"],
      ["for-noor", "Noor's chore", null],
      ["once", "Private to-do", null],
    ]);
  });

  it("says when a repeating one is next due, and not how late it was", () => {
    const board = boardOf({
      chores: [
        chore({
          id: "plants",
          dueOn: "2026-11-16",
          repeat: weekly,
          lastCompletion: doneBy(alex),
        }),
      ],
      todos: [
        todo({
          id: "post",
          dueOn: "2026-11-10",
          repeat: weekly,
          lastMove: { on: today, skipped: false },
        }),
      ],
    });
    expect(board.done.map(({ nextDue, when }) => [nextDue, when])).toEqual([
      ["Next due Mon 16 Nov", null],
      ["Next due tomorrow, Tue 10 Nov", null],
    ]);
  });

  it("doesn't count a skipped time as done", () => {
    const board = boardOf({
      chores: [
        chore({ id: "plants", dueOn: "2026-11-20", lastCompletion: doneBy(alex, today, true) }),
      ],
      todos: [
        todo({
          id: "post",
          dueOn: "2026-11-20",
          repeat: weekly,
          lastMove: { on: today, skipped: true },
        }),
      ],
    });
    expect(board.done).toEqual([]);
  });

  it("opens from a copy saved before to-dos could repeat", () => {
    const { repeat: _repeat, lastMove: _lastMove, ...older } = todo({ id: "old" });
    expect(ids(boardOf({ todos: [older] }).today)).toEqual(["old"]);
  });
});

describe("Coming up", () => {
  const soon = ["2026-11-13", "2026-11-10", "2026-11-12", "2026-11-11"];

  it("offers the next three of the week once nothing is late or due", () => {
    const board = boardOf({
      chores: [
        chore({ id: "anyone", dueOn: "2026-11-10" }),
        chore({ id: "next-month", assignee: alex, dueOn: "2026-12-09" }),
      ],
      todos: soon.map((dueOn) => todo({ id: dueOn, dueOn })),
    });
    expect(ids(board.coming)).toEqual(["2026-11-10", "2026-11-11", "2026-11-12"]);
  });

  it("stays away while something is due", () => {
    const board = boardOf({
      todos: [todo({ id: "due" }), todo({ id: "soon", dueOn: "2026-11-10" })],
    });
    expect(board.coming).toEqual([]);
  });
});

describe("a row that was just ticked", () => {
  it("stays in its place while the counts already leave it out", () => {
    const first = chore({ id: "first", assignee: alex, dueOn: "2026-11-07" });
    const second = chore({ id: "second", dueOn: "2026-11-08" });
    const before = tasksOf({ chores: [first, second] });
    const after = tasksOf({
      chores: [second, { ...first, done: true, lastCompletion: doneBy(alex) }],
    });
    const shown = after.map((task) => {
      const was = before.find(({ id }) => id === task.id);
      return task.done && was ? ticked(was) : task;
    });

    const board = todayBoard(after, shown);
    expect(board.overdue.map(({ id, done }) => [id, done])).toEqual([
      ["first", true],
      ["second", false],
    ]);
    expect(board.done).toEqual([]);
    expect(board.counts).toEqual({ overdue: 1, today: 0, done: 1 });
  });
});

it("says what's left in words", () => {
  expect(whatsLeft({ overdue: 1, today: 2, done: 1 })).toBe("1 overdue, 2 today left");
  expect(whatsLeft({ overdue: 0, today: 2, done: 1 })).toBe("2 today left");
  expect(whatsLeft({ overdue: 0, today: 0, done: 3 })).toBe("All done");
  expect(whatsLeft({ overdue: 0, today: 0, done: 0 })).toBe("Nothing due");
});
