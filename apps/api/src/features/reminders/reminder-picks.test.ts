import { describe, expect, it } from "vitest";

import { pickDailyReminder, type ReminderChore, type ReminderTodo } from "./reminder-picks.ts";

const today = Temporal.PlainDate.from("2026-12-01");
const me = { id: "me", awayToday: false };

const chore = (name: string, overrides: Partial<ReminderChore> = {}): ReminderChore => ({
  id: name,
  name,
  assigneeId: null,
  done: false,
  dueOn: today,
  ...overrides,
});
const todo = (name: string, dueOn: Temporal.PlainDate | null = today): ReminderTodo => ({
  id: name,
  name,
  dueOn,
});

describe("the daily reminder a person gets", () => {
  it("lists chores assigned to them and to nobody, leaving out a housemate's", () => {
    const chores = [
      chore("Bins", { assigneeId: "me" }),
      chore("Plants"),
      chore("Laundry", { assigneeId: "housemate" }),
    ];
    expect(pickDailyReminder(me, today, chores, [])).toEqual({
      title: "2 chores today",
      body: "Bins and Plants",
      url: "/chores",
      tag: "chore-reminder",
    });
  });

  it("lists overdue chores first, and leaves out ones due tomorrow, without a date or done", () => {
    const chores = [
      chore("Bins"),
      chore("Plants", { dueOn: today.subtract({ days: 2 }) }),
      chore("Mop", { dueOn: today.add({ days: 1 }) }),
      chore("Whenever", { dueOn: null }),
      chore("Already done", { done: true }),
    ];
    expect(pickDailyReminder(me, today, chores, [])).toMatchObject({
      title: "1 chore today, 1 overdue",
      body: "Plants and Bins",
    });
  });

  it("sends nothing to someone away today", () => {
    expect(
      pickDailyReminder({ ...me, awayToday: true }, today, [chore("Bins")], [todo("Dentist")]),
    ).toBeNull();
  });

  it("lists their to-dos when they have no household's chores, opening Personal", () => {
    const todos = [
      todo("Dentist"),
      todo("Passport", today.subtract({ days: 1 })),
      todo("Errand", today.add({ days: 1 })),
    ];
    expect(pickDailyReminder(me, today, [], todos)).toEqual({
      title: "1 due today, 1 overdue",
      body: "Passport and Dentist",
      url: "/personal",
      tag: "chore-reminder",
    });
  });

  it("sends nothing when nothing is due", () => {
    const chores = [
      chore("Mop", { dueOn: today.add({ days: 1 }) }),
      chore("Laundry", { assigneeId: "housemate" }),
    ];
    expect(pickDailyReminder(me, today, chores, [todo("Someday", null)])).toBeNull();
  });

  it("goes by the person's own date, not the UTC one", () => {
    // 20:00 UTC on 1 December is already 2 December in Kiritimati
    const theirToday = Temporal.Instant.from("2026-12-01T20:00Z")
      .toZonedDateTimeISO("Pacific/Kiritimati")
      .toPlainDate();
    const chores = [chore("Bins", { dueOn: today.add({ days: 1 }) })];
    expect(pickDailyReminder(me, theirToday, chores, [])).toMatchObject({
      title: "1 chore today",
    });
    expect(pickDailyReminder(me, today, chores, [])).toBeNull();
  });
});
