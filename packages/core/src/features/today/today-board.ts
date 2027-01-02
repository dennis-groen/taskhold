import { dueGroup, localDate, nextDue, rowDueLabel } from "../../lib/dates.ts";
import { firstName, type PersonSummary } from "../../lib/shared-with.ts";

export type TodayChore = {
  id: string;
  name: string;
  notes: string | null;
  dueOn: string | null;
  repeat: object | null;
  assignee: PersonSummary | null;
  done: boolean;
  held: boolean;
  lastCompletion: {
    completedOn: string;
    skipped: boolean;
    completedBy: PersonSummary | null;
  } | null;
};

export type TodayTodo = {
  id: string;
  name: string;
  notes: string | null;
  dueOn: string | null;
  repeat?: object | null;
  done: boolean;
  doneAt: string | null;
  lastMove?: { on: string; skipped: boolean } | null;
};

export type TodayGroup = "overdue" | "today" | "coming" | "done";

export type TodayTask = {
  id: string;
  kind: "chore" | "todo";
  group: TodayGroup;
  name: string;
  dueOn: string;
  when: string | null;
  whose: string;
  yours: boolean;
  hasNotes: boolean;
  done: boolean;
  doneBy: string | null;
  nextDue: string | null;
};

export type TodayCounts = { overdue: number; today: number; done: number };

export type TodayBoard = {
  overdue: TodayTask[];
  today: TodayTask[];
  coming: TodayTask[];
  done: TodayTask[];
  counts: TodayCounts;
};

const MAX_COMING = 3;

type Day = { viewerId: string; today: string; alone: boolean };

export function todayTasks(
  { chores, todos }: { chores: readonly TodayChore[]; todos: readonly TodayTodo[] },
  day: Day,
): TodayTask[] {
  return [
    ...chores.flatMap((chore) => choreTask(chore, day) ?? []),
    ...todos.flatMap((todo) => todoTask(todo, day.today) ?? []),
  ];
}

function choreTask(chore: TodayChore, { viewerId, today, alone }: Day): TodayTask | null {
  const { assignee, lastCompletion } = chore;
  const yours = assignee?.id === viewerId;
  const forYou = yours || !assignee;
  const by = lastCompletion?.completedBy ?? null;
  const youDidIt = by?.id === viewerId;
  const doneToday =
    isToday(lastCompletion?.completedOn, lastCompletion?.skipped, today) && (forYou || youDidIt);
  const group = groupOf({
    due: chore.done || chore.held ? null : chore.dueOn,
    today,
    doneToday,
    showsDue: forYou,
    showsComing: yours,
  });
  if (!group) return null;
  return {
    ...common(chore, group, today),
    kind: "chore",
    whose: alone ? "Chore" : whoseChore(assignee, yours),
    yours,
    doneBy: group === "done" ? housemateName(by, viewerId) : null,
  };
}

function isToday(on: string | undefined, skipped: boolean | undefined, today: string): boolean {
  return on === today && !skipped;
}

function housemateName(person: PersonSummary | null, viewerId: string): string | null {
  return person && person.id !== viewerId ? firstName(person.name) : null;
}

function todoTask(todo: TodayTodo, today: string): TodayTask | null {
  const { lastMove } = todo;
  const doneToday = todo.repeat
    ? isToday(lastMove?.on, lastMove?.skipped, today)
    : todo.doneAt !== null && localDate(todo.doneAt) === today;
  const group = groupOf({
    due: todo.done ? null : todo.dueOn,
    today,
    doneToday,
    showsDue: true,
    showsComing: true,
  });
  if (!group) return null;
  return {
    ...common(todo, group, today),
    kind: "todo",
    whose: "Private to-do",
    yours: true,
    doneBy: null,
  };
}

function groupOf({
  due,
  today,
  doneToday,
  showsDue,
  showsComing,
}: {
  due: string | null;
  today: string;
  doneToday: boolean;
  showsDue: boolean;
  showsComing: boolean;
}): TodayGroup | null {
  const when = dueGroup(due, today);
  if (showsDue && (when === "overdue" || when === "today")) return when;
  if (doneToday) return "done";
  return showsComing && when === "week" ? "coming" : null;
}

function common(task: TodayChore | TodayTodo, group: TodayGroup, today: string) {
  const done = group === "done";
  const next = done && task.repeat && task.dueOn && task.dueOn > today ? task.dueOn : null;
  return {
    id: task.id,
    group,
    name: task.name,
    dueOn: task.dueOn ?? "",
    when: !done && task.dueOn ? rowDueLabel(task.dueOn, today) : null,
    hasNotes: Boolean(task.notes),
    done,
    nextDue: next && nextDue(next, today),
  };
}

function whoseChore(assignee: PersonSummary | null, yours: boolean): string {
  if (!assignee) return "Anyone's chore";
  return yours ? "Your chore" : `${firstName(assignee.name)}'s chore`;
}

export function todayBoard(
  tasks: readonly TodayTask[],
  shown: readonly TodayTask[] = tasks,
): TodayBoard {
  const inGroup = (group: TodayGroup) => shown.filter((task) => task.group === group);
  const overdue = inGroup("overdue").toSorted(byDay);
  const today = inGroup("today").toSorted(byDay);
  const clear = overdue.length + today.length === 0;
  return {
    overdue,
    today,
    coming: clear ? inGroup("coming").toSorted(byDay).slice(0, MAX_COMING) : [],
    done: inGroup("done"),
    counts: todayCounts(tasks),
  };
}

function byDay(a: TodayTask, b: TodayTask): number {
  return a.dueOn.localeCompare(b.dueOn) || a.kind.localeCompare(b.kind);
}

export function todayCounts(tasks: readonly TodayTask[]): TodayCounts {
  const count = (group: TodayGroup) => tasks.filter((task) => task.group === group).length;
  return { overdue: count("overdue"), today: count("today"), done: count("done") };
}

export function ticked(task: TodayTask): TodayTask {
  return { ...task, done: true };
}

export function whatsLeft({ overdue, today, done }: TodayCounts): string {
  const left = [overdue > 0 && `${overdue} overdue`, today > 0 && `${today} today`].filter(Boolean);
  if (left.length > 0) return `${left.join(", ")} left`;
  return done > 0 ? "All done" : "Nothing due";
}
