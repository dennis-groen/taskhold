// How the To-dos page lays out and counts a person's to-dos, and how a to-do's due date is said on
// its row and its sheet. Pure, so a redesign of the page can't change what it counts.

import { daysBetween, type DueGroup, dueGroup, groupCount, rowDueLabel } from "@/lib/dates.ts";

import type { Todo } from "./todos.api.ts";

export type TodoSection = {
  group: DueGroup;
  /** "Overdue", "Today", "This week", "Later", "No date" */
  label: string;
  /** In the order they came */
  todos: Todo[];
  /** Beside the heading: "All done", "2 left", 3 */
  count: number | string;
  /** The heading takes the alert tone */
  late: boolean;
};

export type TodoBoard = {
  /** Overdue and Today: the main column */
  now: TodoSection[];
  /** This week, Later and No date: the side column */
  later: TodoSection[];
  /** Done and no longer settling */
  done: Todo[];
  counts: { open: number; overdue: number; done: number };
  /** What the main column says when nothing is due now; null when `now` has sections */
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

/**
 * The page's sections, done list, header counts and empty state. `settling` holds the to-dos just
 * ticked or unticked here: they stay among the open ones for a moment, so a slip can be untapped
 * in place. `shown` is the to-dos as their rows look meanwhile, where they differ: a repeating one
 * just ticked is due next time already, but stays ticked in its old place. The counts go by `todos`.
 */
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
      ? [{ group, label, todos: inGroup, ...groupCount(group, inGroup) }]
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

/** When a to-do is due, as its row and its sheet say it */
export function todoDue(
  todo: Todo,
  today: string,
): {
  /** Row label: null when done, undated or due today (its group says so) */
  row: string | null;
  /** Sheet line: "Due today", "Was due yesterday", "3 days late", …; null when undated */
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

/** "Due today", "Due tomorrow", "Due Sat 21 Nov", "Was due yesterday", "3 days late" */
function sheetLine(label: string | null, past: boolean): string {
  if (label === null) return "Due today";
  if (label === "Yesterday") return "Was due yesterday";
  if (label === "Tomorrow") return "Due tomorrow";
  return past ? label : `Due ${label}`;
}

/** Open to-dos, for the header, DeskScene and the rail's badge */
export function openTodoCount(todos: readonly Todo[]): number {
  return todos.filter((todo) => !todo.done).length;
}
