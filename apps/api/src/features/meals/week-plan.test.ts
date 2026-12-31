import { describe, expect, it } from "vitest";

import { moveDay, pickMeal, planDay } from "./week-plan.ts";

const lasagne = { id: "lasagne", name: "Lasagne", forgotten: false };
const curry = { id: "curry", name: "Green curry", forgotten: true };

describe("pickMeal", () => {
  it("prefers the meal found by id, even when the name points at another", () => {
    expect(pickMeal({ byId: lasagne, byName: curry })).toEqual({
      kind: "known",
      meal: lasagne,
      remember: false,
    });
  });

  it("uses the meal found by name only when there is no id match", () => {
    expect(pickMeal({ byId: null, byName: lasagne })).toEqual({
      kind: "known",
      meal: lasagne,
      remember: false,
    });
  });

  it("brings back a forgotten meal", () => {
    expect(pickMeal({ byId: curry, byName: null })).toEqual({
      kind: "known",
      meal: curry,
      remember: true,
    });
  });

  it("makes a new meal when neither is found", () => {
    expect(pickMeal({ byId: null, byName: null })).toEqual({ kind: "new" });
  });
});

describe("planDay", () => {
  const tuesday = "2026-12-01";
  const occupant = { id: "p-curry", mealId: "curry", day: tuesday };
  const same = { id: "p-lasagne", mealId: "lasagne", day: "2026-12-03" };

  it("leaves a planned meal whose id is already in, even with another on the day", () => {
    expect(planDay({ id: "p-lasagne" }, { sameId: same, onDay: occupant })).toEqual({
      kind: "already",
    });
    expect(planDay({ id: "p-lasagne", replaces: null }, { sameId: same, onDay: occupant })).toEqual(
      { kind: "already" },
    );
  });

  it("takes the day's place when nothing says what it replaces", () => {
    expect(planDay({ id: "p-new" }, { sameId: null, onDay: occupant })).toEqual({
      kind: "plan",
      clears: occupant,
    });
  });

  it("takes the day's place from the planned meal it replaces", () => {
    expect(
      planDay({ id: "p-new", replaces: "p-curry" }, { sameId: null, onDay: occupant }),
    ).toEqual({ kind: "plan", clears: occupant });
  });

  it("refuses a day someone else has planned since", () => {
    expect(
      planDay({ id: "p-new", replaces: "p-other" }, { sameId: null, onDay: occupant }),
    ).toEqual({ kind: "taken", by: occupant });
    expect(planDay({ id: "p-new", replaces: null }, { sameId: null, onDay: occupant })).toEqual({
      kind: "taken",
      by: occupant,
    });
  });

  it("plans an empty day, clearing nothing", () => {
    expect(planDay({ id: "p-new", replaces: null }, { sameId: null, onDay: null })).toEqual({
      kind: "plan",
      clears: null,
    });
  });
});

describe("moveDay", () => {
  const moving = { id: "p-lasagne", mealId: "lasagne", day: "2026-12-01" };

  it("leaves a meal moved onto its own day", () => {
    expect(moveDay(moving, Temporal.PlainDate.from("2026-12-01"), null)).toEqual({
      kind: "unchanged",
    });
  });

  it("moves onto an empty day", () => {
    expect(moveDay(moving, "2026-12-02", null)).toEqual({
      kind: "move",
      from: "2026-12-01",
      swapWith: null,
    });
  });

  it("swaps with the meal planned on the day", () => {
    const other = { id: "p-curry", mealId: "curry", day: Temporal.PlainDate.from("2026-12-02") };
    const move = moveDay(moving, "2026-12-02", other);
    expect(move).toEqual({ kind: "move", from: "2026-12-01", swapWith: other });
    expect(move.kind === "move" && move.swapWith).toBe(other);
  });
});
