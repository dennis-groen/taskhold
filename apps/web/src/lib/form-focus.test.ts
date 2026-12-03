import { describe, expect, it } from "vitest";

import { focusesForm } from "./form-focus.ts";

describe("where focus goes when a form opens", () => {
  it("goes to the first field of a form for typing, however it was opened", () => {
    for (const openedBy of ["touch", "mouse", "pen", "keyboard", ""]) {
      expect(focusesForm({ forTyping: true, openedBy })).toBe(false);
    }
  });

  it("goes to the form when changing something by touch, so no keyboard pops up", () => {
    expect(focusesForm({ forTyping: false, openedBy: "touch" })).toBe(true);
  });

  it("goes to the first field when changing something with a keyboard, mouse or pen", () => {
    for (const openedBy of ["mouse", "pen", "keyboard", ""]) {
      expect(focusesForm({ forTyping: false, openedBy })).toBe(false);
    }
  });
});
