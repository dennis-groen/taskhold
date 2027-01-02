import { expect, it } from "vitest";

import { todoDraftOf, todoInputOf } from "./todo-draft.ts";

it("sends what the form shows, without the spaces around it", () => {
  const draft = todoDraftOf({ dueOn: "2027-01-02", notes: null });
  expect(todoInputOf(" Call the bank ", { ...draft, notes: " ask for Ann " })).toEqual({
    name: "Call the bank",
    notes: "ask for Ann",
    dueOn: "2027-01-02",
    repeat: null,
  });
  expect(todoInputOf("Call the bank", draft).notes).toBeNull();
});
