import { describe, expect, it } from "vitest";

import { todoSheet } from "./todo-sheet.ts";
import type { Todo } from "./todos.api.ts";

const at = {
  today: "2026-12-07",
  now: Temporal.Instant.from("2026-12-07T08:20:00Z"),
  timeZone: "UTC",
};

const plain: Todo = {
  id: "rent",
  name: "Send the rent",
  notes: null,
  dueOn: "2026-12-07",
  done: false,
  doneAt: null,
  repeat: null,
  lastDoneOn: null,
  lastMove: null,
  createdAt: "2026-11-01T09:00:00Z",
};
const rent: Todo = {
  ...plain,
  repeat: { kind: "fixed", unit: "month", every: 1, week: 1, weekday: 1, anchor: "2026-11-02" },
  lastDoneOn: "2026-11-02",
};
const ticked: Todo = {
  ...rent,
  dueOn: "2027-01-04",
  lastDoneOn: "2026-12-07",
  lastMove: {
    on: "2026-12-07",
    at: "2026-12-07T08:14:00Z",
    skipped: false,
    dueOn: "2026-12-07",
    lastDoneOn: "2026-11-02",
  },
};

const sharing = (fields: Partial<Todo>) =>
  todoSheet({ ...plain, ...fields }, { ...at, shareNotes: true }).moving;

describe("a repeating to-do's sheet", () => {
  it("says how it repeats, when it was last done and when a tick makes it due", () => {
    expect(todoSheet(rent, at)).toMatchObject({
      facts: { due: { text: "Today", late: false }, repeat: "Monthly on the first Mon" },
      primary: { kind: "button", title: "Mark done", sub: "Next due Mon 4 Jan" },
      others: [
        { action: "skip", sub: "Next due Mon 4 Jan" },
        { action: "putOff", sub: "Due tomorrow" },
      ],
      explainer: "Skip moves it on without counting as done. Put off only changes the date.",
      latest: null,
    });
  });

  it("offers to take back a tick for a day, and has nothing to mark until tomorrow", () => {
    const view = todoSheet(ticked, at);
    expect(view.primary).toEqual({ kind: "done", title: "Done today", detail: "08:14" });
    expect(view.facts?.lastDone).toBe("Today");
    expect(view.latest).toEqual({ ticked: true, what: "You marked it done.", when: "08:14" });

    const dayLater = { ...at, now: Temporal.Instant.from("2026-12-08T08:14:00Z") };
    expect(todoSheet(ticked, dayLater).latest).toBeNull();
  });

  it("reads one saved by an app from before to-dos repeated as a one-off", () => {
    const saved = structuredClone(plain);
    for (const field of ["repeat", "lastDoneOn", "lastMove"]) Reflect.deleteProperty(saved, field);
    expect(todoSheet(saved, at)).toEqual(todoSheet(plain, at));
  });
});

const moving = (fields: Partial<Todo>) => todoSheet({ ...plain, ...fields }, at).moving;

describe("what moving to chores says is lost", () => {
  it("names the notes and when it was last done, when there are any", () => {
    expect(moving({})).toBe("It becomes a one-off chore for anyone in the household.");
    expect(moving({ notes: "Stamp" })).toContain("Notes aren't shared");
    expect(moving(rent)).toBe(
      "It becomes a repeating chore for anyone in the household. When it was last done isn't kept.",
    );
    expect(moving({ ...rent, notes: "IBAN" })).toContain("Its notes and when it was last done");
  });

  it("says who can read the notes when they're shared", () => {
    expect(sharing({ notes: "Stamp" })).toBe(
      "It becomes a one-off chore for anyone in the household. Everyone in it can read the notes.",
    );
    expect(sharing({ ...rent, notes: "IBAN" })).toBe(
      "It becomes a repeating chore for anyone in the household. Everyone in it can read the notes. When it was last done isn't kept.",
    );
    expect(sharing({})).toBe(moving({}));
  });

  it("says a long name is cut", () => {
    expect(moving({ name: "a".repeat(60) })).not.toContain("cut");
    expect(moving({ name: "a".repeat(61) })).toContain("cut to 60 characters");
  });
});

describe("a one-off to-do's sheet", () => {
  it("can be marked done or put off when it's due, but not skipped", () => {
    const view = todoSheet(plain, at);
    expect(view.facts).toBeNull();
    expect(view.primary).toEqual({ kind: "button", title: "Mark done", sub: null });
    expect(view.others.map((other) => other.action)).toEqual(["putOff"]);
  });
});
