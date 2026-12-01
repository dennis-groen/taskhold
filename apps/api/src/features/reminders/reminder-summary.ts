// What the daily reminder says: whose chores it's about, which chores and to-dos are due, and the
// title and names it shows. The API sends it as a push notification; the web app shows the same
// text as a preview before someone turns reminders on. Both import this one file (the web app as
// @taskhold/api/reminder-summary), so the preview can't promise something the phone won't say.
//
// It imports nothing at runtime (lint enforces it), so the web app bundles only this file.

/** A chore or to-do the reminder may name. One without a due date, or due after today, isn't due. */
export type DueThing = { name: string; dueOn: Temporal.PlainDate | null };

/** The reminder's text, and where tapping it goes */
export type DailyReminder = { title: string; body: string; url: "/chores" | "/personal" };

// A reminder names this many things, then says how many more there are
const NAMES_SHOWN = 4;

/** Whether a chore is one the person's reminder is about: not done, and theirs or nobody's */
export function remindsAbout(
  chore: { done: boolean; assignee?: { id: string } | null },
  userId: string,
): boolean {
  return !chore.done && (!chore.assignee || chore.assignee.id === userId);
}

/**
 * "2 chores today, 1 overdue" with their names, overdue first; null when nothing is due. When
 * to-dos are due too, everything is counted together ("3 due today, 1 overdue"), the names list
 * chores before to-dos, and tapping it opens Personal if no chore is in it.
 */
export function dailyReminder(
  today: Temporal.PlainDate,
  chores: readonly DueThing[],
  todos: readonly DueThing[] = [],
): DailyReminder | null {
  const dueChores = splitDue(chores, today);
  const dueTodos = splitDue(todos, today);
  const names = [...dueChores.overdue, ...dueTodos.overdue, ...dueChores.today, ...dueTodos.today];
  if (names.length === 0) return null;

  const withTodos = dueTodos.today.length + dueTodos.overdue.length > 0;
  const choresDue = dueChores.today.length + dueChores.overdue.length > 0;
  const dueToday = dueChores.today.length + dueTodos.today.length;
  const overdue = dueChores.overdue.length + dueTodos.overdue.length;

  const parts = [];
  if (dueToday > 0) parts.push(withTodos ? `${dueToday} due today` : `${count(dueToday)} today`);
  if (overdue > 0) {
    parts.push(dueToday > 0 || withTodos ? `${overdue} overdue` : `${count(overdue)} overdue`);
  }
  const shown = names.slice(0, NAMES_SHOWN);
  const more = names.length - shown.length;
  const body =
    more > 0
      ? `${shown.join(", ")} and ${more} more`
      : new Intl.ListFormat("en", { type: "conjunction" }).format(shown);
  return { title: parts.join(", "), body, url: choresDue ? "/chores" : "/personal" };
}

/** Names due today and overdue, soonest due first so both apps list them in the same order */
function splitDue(things: readonly DueThing[], today: Temporal.PlainDate) {
  const due = { today: [] as string[], overdue: [] as string[] };
  const dated = things.filter((thing): thing is { name: string; dueOn: Temporal.PlainDate } =>
    Boolean(thing.dueOn),
  );
  for (const { name, dueOn } of dated.toSorted((a, b) =>
    Temporal.PlainDate.compare(a.dueOn, b.dueOn),
  )) {
    const order = Temporal.PlainDate.compare(dueOn, today);
    if (order === 0) due.today.push(name);
    else if (order < 0) due.overdue.push(name);
  }
  return due;
}

function count(n: number): string {
  return n === 1 ? "1 chore" : `${n} chores`;
}
