// What a to-do's sheet says and offers: when it's due and how it repeats, Mark done or what stands in
// for it, Skip this time and Put off, and taking back its latest tick or skip. Pure, with the moment
// passed in. What can be done comes from todoActions.
import { daysBetween, momentLabel, pastDateLabel, rowDueLabel, shortDate } from "@/lib/dates.ts";
import { repeatLabel } from "@/lib/repeat-rules.ts";
import { canStillUndo } from "@/lib/undo-window.ts";

import { todoActions } from "./todo-actions.ts";
import type { Todo } from "./todos.api.ts";

export type TodoSheetView = {
  /** For one that repeats; a one-off to-do says when it's due under its name instead */
  facts: {
    due: { text: string; late: boolean };
    /** "Every 3 days", "Monthly on the first Mon" */
    repeat: string;
    /** "Today", "3 days ago", "Not yet" */
    lastDone: string;
  } | null;
  /** The big button with its sub ("Next due Tue 29 Dec"), or that it's ticked off today already */
  primary:
    | { kind: "button"; title: string; sub: string | null }
    | { kind: "done"; title: string; detail: string };
  /** Skip this time and Put off, in that order, only those offered */
  others: { action: "skip" | "putOff"; title: string; sub: string }[];
  /** The latest tick or skip while it can be taken back: "Skipped", "Today, 08:14" */
  latest: { what: string; when: string } | null;
  /** What Move to chores makes of it */
  moving: string;
};

export function todoSheet(
  todo: Todo,
  at: {
    /** YYYY-MM-DD, the device's date */
    today: string;
    /** For the undo window */
    now: Temporal.Instant;
    /** For when the latest tick was */
    timeZone: string;
  },
): TodoSheetView {
  const { today } = at;
  const actions = todoActions(todo, today);
  const others: TodoSheetView["others"] = [];
  if (actions.skip) {
    others.push({
      action: "skip",
      title: "Skip this time",
      sub: `Next due ${shortDate(actions.skip.dueOn)}`,
    });
  }
  if (actions.putOff) others.push({ action: "putOff", title: "Put off", sub: "Due tomorrow" });
  return {
    facts: todo.repeat
      ? {
          due: dueFact(todo, today),
          repeat: repeatLabel(todo.repeat),
          lastDone: todo.lastDoneOn
            ? capitalised(pastDateLabel(todo.lastDoneOn, today))
            : "Not yet",
        }
      : null,
    primary: primaryOf(todo, actions.complete),
    others,
    latest: latestMove(todo, at),
    moving: movingLine(todo),
  };
}

function primaryOf(todo: Todo, complete: { dueOn: string } | null): TodoSheetView["primary"] {
  if (!todo.repeat) {
    return { kind: "button", title: todo.done ? "Mark not done" : "Mark done", sub: null };
  }
  return complete
    ? { kind: "button", title: "Mark done", sub: `Next due ${shortDate(complete.dueOn)}` }
    : { kind: "done", title: "Done today", detail: "Marking it again changes nothing" };
}

function dueFact({ dueOn }: Todo, today: string): { text: string; late: boolean } {
  if (dueOn === null) return { text: "No date", late: false };
  return { text: rowDueLabel(dueOn, today) ?? "Today", late: daysBetween(today, dueOn) < 0 };
}

function latestMove(
  { repeat, lastMove }: Todo,
  at: { today: string; now: Temporal.Instant; timeZone: string },
): TodoSheetView["latest"] {
  if (!repeat || !lastMove) return null;
  const made = Temporal.Instant.from(lastMove.at);
  if (!canStillUndo(made, at.now)) return null;
  return {
    what: lastMove.skipped ? "You skipped it." : "You marked it done.",
    when: momentLabel(made, lastMove.on, at),
  };
}

function movingLine({ repeat, notes }: Todo): string {
  const becomes = repeat
    ? "It becomes a chore for anyone in the household, repeating as it does now."
    : "It becomes a one-off chore for anyone in the household.";
  return notes
    ? `${becomes} Notes aren't shared: they're deleted, after a moment to undo.`
    : becomes;
}

function capitalised(label: string): string {
  return label.charAt(0).toUpperCase() + label.slice(1);
}
