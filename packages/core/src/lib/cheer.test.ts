import { describe, expect, it } from "vitest";

import { clearsTheLast, dueBy } from "./cheer.ts";

const open = (item: { checked: boolean }) => !item.checked;

describe("clearsTheLast", () => {
  it("cheers when the tick takes the last open one", () => {
    const last = { checked: false };
    expect(clearsTheLast([{ checked: true }, last], last, open)).toBe(true);
  });

  it("stays quiet while others are still open", () => {
    const one = { checked: false };
    expect(clearsTheLast([one, { checked: false }], one, open)).toBe(false);
  });

  it("stays quiet for a tick on something that didn't count", () => {
    const ticked = { checked: true };
    expect(clearsTheLast([ticked, { checked: false }], ticked, open)).toBe(false);
    expect(clearsTheLast([ticked], ticked, open)).toBe(false);
  });
});

describe("dueBy", () => {
  const due = dueBy("2026-12-20");

  it("counts what's due today or overdue and not done", () => {
    expect(due({ done: false, dueOn: "2026-12-20" })).toBe(true);
    expect(due({ done: false, dueOn: "2026-12-18" })).toBe(true);
  });

  it("leaves out later, undated and done things", () => {
    expect(due({ done: false, dueOn: "2026-12-21" })).toBe(false);
    expect(due({ done: false, dueOn: null })).toBe(false);
    expect(due({ done: true, dueOn: "2026-12-20" })).toBe(false);
  });

  it("makes the last overdue to-do clear the day", () => {
    const late = { done: false, dueOn: "2026-12-19" };
    const later = { done: false, dueOn: "2026-12-24" };
    expect(clearsTheLast([late, later], late, due)).toBe(true);
  });
});
