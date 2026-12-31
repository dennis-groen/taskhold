import { describe, expect, it } from "vitest";

import { CHORE_NAME_LENGTH, choreFromTodo } from "./chore-from-todo.ts";

const todo = { name: "Post the letter", notes: null, lastDoneOn: null };
const keepsAll = { nameCut: false, notes: false, lastDone: false };

describe("choreFromTodo", () => {
  it("keeps a name of the chore length whole and cuts a longer one", () => {
    const whole = "a".repeat(CHORE_NAME_LENGTH);
    expect(choreFromTodo({ ...todo, name: whole }, undefined)).toEqual({
      name: whole,
      notes: null,
      loses: keepsAll,
    });
    expect(choreFromTodo({ ...todo, name: `${whole}b` }, undefined)).toEqual({
      name: whole,
      notes: null,
      loses: { ...keepsAll, nameCut: true },
    });
  });

  it("cuts at 60 characters without trimming what is left", () => {
    expect(CHORE_NAME_LENGTH).toBe(60);
    const name = `${"a".repeat(59)} rest`;
    const move = choreFromTodo({ ...todo, name }, undefined);
    expect(move !== "notes-changed" && move.name).toBe(`${"a".repeat(59)} `);
  });

  it("keeps shared notes that match the to-do's", () => {
    expect(choreFromTodo({ ...todo, notes: "Stamp" }, "Stamp")).toEqual({
      name: "Post the letter",
      notes: "Stamp",
      loses: keepsAll,
    });
  });

  it("refuses when the shared notes no longer match", () => {
    expect(choreFromTodo({ ...todo, notes: "Stamp" }, "Old stamp")).toBe("notes-changed");
    expect(choreFromTodo(todo, "Stamp")).toBe("notes-changed");
  });

  it("drops notes that aren't shared, losing them only when there were some", () => {
    expect(choreFromTodo({ ...todo, notes: "Stamp" }, undefined)).toEqual({
      name: "Post the letter",
      notes: null,
      loses: { ...keepsAll, notes: true },
    });
  });

  it("loses the last done day whenever the to-do has one", () => {
    const done = choreFromTodo({ ...todo, lastDoneOn: "2026-12-30" }, undefined);
    expect(done !== "notes-changed" && done.loses.lastDone).toBe(true);
    const plain = Temporal.PlainDate.from("2026-12-30");
    const typed = choreFromTodo({ ...todo, lastDoneOn: plain }, undefined);
    expect(typed !== "notes-changed" && typed.loses.lastDone).toBe(true);
  });

  it("gives no notes and loses nothing when sharing is asked for a to-do without notes", () => {
    expect(choreFromTodo(todo, undefined)).toEqual({
      name: "Post the letter",
      notes: null,
      loses: keepsAll,
    });
  });
});
