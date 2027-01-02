import { daysBetween, type DueGroup, dueGroup, groupCount, rowDueLabel } from "../../lib/dates.ts";

import type { Todo } from "./todos.api.ts";

export type TodoSection = {
  group: DueGroup;
  label: string;
  todos: Todo[];
  count: number | string;
  late: boolean;
  soon: boolean;
};

export type TodoBoard = {
  now: TodoSection[];
  later: TodoSection[];
  done: Todo[];
  counts: { open: number; overdue: number; done: number };
  empty: { says: string; anyTodos: boolean } | null;
};

const DUE_GROUPS: { group: DueGroup; label: string }[] = [
  { group: "overdue", label: "Overdue" },
  { group: "today", label: "Today" },
  { group: "week", label: "This week" },
  { group: "later", label: "Later" },
  { group: "anytime", label: "No date" },
];

const isNow = (group: DueGroup) => group === "overdue" || group === "today";

export function todoBoard(
  todos: readonly Todo[],
  today: string,
  settling: ReadonlySet<string>,
  shown: readonly Todo[] = todos,
): TodoBoard {
  const open = shown.filter((todo) => !todo.done || settling.has(todo.id));
  const done = shown.filter((todo) => todo.done && !settling.has(todo.id));

  const sections = DUE_GROUPS.flatMap(({ group, label }): TodoSection[] => {
    const inGroup = open.filter((todo) => dueGroup(todo.dueOn, today) === group);
    return inGroup.length > 0
      ? [{ group, label, todos: inGroup, soon: !isNow(group), ...groupCount(group, inGroup) }]
      : [];
  });
  const now = sections.filter((section) => isNow(section.group));
  const later = sections.filter((section) => !isNow(section.group));

  const openCount = openTodoCount(todos);
  return {
    now,
    later,
    done,
    counts: {
      open: openCount,
      overdue: todos.filter((todo) => !todo.done && dueGroup(todo.dueOn, today) === "overdue")
        .length,
      done: todos.length - openCount,
    },
    empty:
      now.length > 0
        ? null
        : {
            says:
              later.length > 0
                ? "Nothing due today."
                : done.length > 0
                  ? "Nothing left to do."
                  : "Nothing here yet. Jot down something you need to do, like Renew passport.",
            anyTodos: todos.length > 0,
          },
  };
}

export function todoDue(
  todo: Todo,
  today: string,
): {
  row: string | null;
  line: string | null;
  late: boolean;
} {
  if (todo.dueOn === null) return { row: null, line: null, late: false };
  const label = rowDueLabel(todo.dueOn, today);
  const past = daysBetween(today, todo.dueOn) < 0;
  return {
    row: todo.done ? null : label,
    line: sheetLine(label, past),
    late: !todo.done && past,
  };
}

function sheetLine(label: string | null, past: boolean): string {
  if (label === null) return "Due today";
  if (label === "Yesterday") return "Was due yesterday";
  if (label === "Tomorrow") return "Due tomorrow";
  return past ? label : `Due ${label}`;
}

export function openTodoCount(todos: readonly Todo[]): number {
  return todos.filter((todo) => !todo.done).length;
}
