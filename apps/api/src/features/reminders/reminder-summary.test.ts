import { describe, expect, it } from "vitest";

import { dailyReminder, remindsAbout, type DueThing } from "./reminder-summary.ts";

const today = Temporal.PlainDate.from("2026-12-01");
const dueToday = (...names: string[]): DueThing[] => names.map((name) => ({ name, dueOn: today }));
const overdue = (...names: string[]): DueThing[] =>
  names.map((name) => ({ name, dueOn: today.subtract({ days: 2 }) }));

describe("the daily reminder", () => {
  it("names a few chores, overdue first, and counts the rest", () => {
    expect(dailyReminder(today, [...dueToday("A", "B", "C"), ...overdue("D", "E", "F")])).toEqual({
      title: "3 chores today, 3 overdue",
      body: "D, E, F, A and 2 more",
      url: "/chores",
    });
    expect(dailyReminder(today, overdue("Bins"))).toMatchObject({
      title: "1 chore overdue",
      body: "Bins",
    });
  });

  it("joins the last two names with 'and'", () => {
    expect(dailyReminder(today, dueToday("Bins", "Hoover"))).toMatchObject({
      title: "2 chores today",
      body: "Bins and Hoover",
    });
  });

  it("leaves out what has no due date or is due after today", () => {
    const later = { name: "Mop", dueOn: today.add({ days: 1 }) };
    const whenever = { name: "Whenever", dueOn: null };
    expect(dailyReminder(today, [later, whenever, ...dueToday("Bins")])).toMatchObject({
      title: "1 chore today",
      body: "Bins",
    });
    expect(dailyReminder(today, [later, whenever], [later])).toBeNull();
    expect(dailyReminder(today, [])).toBeNull();
  });

  it("counts to-dos with chores, and goes to Personal when only to-dos are due", () => {
    expect(dailyReminder(today, dueToday("Bins"), overdue("Passport"))).toEqual({
      title: "1 due today, 1 overdue",
      body: "Passport and Bins",
      url: "/chores",
    });
    expect(dailyReminder(today, [], dueToday("Dentist"))).toEqual({
      title: "1 due today",
      body: "Dentist",
      url: "/personal",
    });
    expect(dailyReminder(today, [], overdue("A", "B"))).toMatchObject({
      title: "2 overdue",
      url: "/personal",
    });
  });

  it("lists the longest overdue first, whatever order they come in", () => {
    const lastWeek = { name: "Passport", dueOn: today.subtract({ days: 7 }) };
    expect(dailyReminder(today, [], [...overdue("Dentist"), lastWeek])).toMatchObject({
      body: "Passport and Dentist",
    });
  });
});

describe("whose chores a reminder is about", () => {
  it("is the person's own chores and nobody's, not done", () => {
    const mine = { id: "me" };
    expect(remindsAbout({ done: false, assignee: mine }, "me")).toBe(true);
    expect(remindsAbout({ done: false, assignee: null }, "me")).toBe(true);
    expect(remindsAbout({ done: false, assignee: { id: "them" } }, "me")).toBe(false);
    expect(remindsAbout({ done: true, assignee: mine }, "me")).toBe(false);
    // A chore saved on the device in an older shape may have no assignee at all
    expect(remindsAbout({ done: false }, "me")).toBe(true);
  });
});
