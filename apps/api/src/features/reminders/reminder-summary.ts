export type DueThing = { name: string; dueOn: Temporal.PlainDate | null };

export type DailyReminder = { title: string; body: string; url: "/chores" | "/personal" };

const NAMES_SHOWN = 4;

export function remindsAbout(
  chore: { done: boolean; assignee?: { id: string } | null },
  userId: string,
): boolean {
  return !chore.done && (!chore.assignee || chore.assignee.id === userId);
}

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
