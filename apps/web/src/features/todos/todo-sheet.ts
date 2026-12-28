// What a to-do's sheet says and offers: when it's due and how it repeats, Mark done or what stands in
// for it, Skip this time and Put off, and taking back its latest tick or skip. Pure, with the moment
// passed in. What can be done comes from todoActions.
import { momentLabel, pastDateLabel, shortDate, timeLabel } from "@/lib/dates.ts";
import { repeatLabel } from "@/lib/repeat-rules.ts";
import {
  capitalised,
  dueFact,
  explainOthers,
  otherActions,
  type OtherAction,
} from "@/lib/sheet-words.ts";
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
  others: OtherAction[];
  /** How Skip differs from Mark done, which leads to the same date; null when it isn't offered */
  explainer: string | null;
  /** The latest tick or skip while it can be taken back: "You skipped it.", "Today, 08:14" */
  latest: { ticked: boolean; what: string; when: string } | null;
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
  const others = otherActions(actions);
  const latest = latestMove(todo, at);
  return {
    facts: todo.repeat
      ? {
          due: dueFact(todo.dueOn, today),
          repeat: repeatLabel(todo.repeat),
          lastDone: todo.lastDoneOn
            ? capitalised(pastDateLabel(todo.lastDoneOn, today))
            : "Not yet",
        }
      : null,
    primary: primaryOf(todo, actions.complete, latest),
    others,
    explainer: actions.skip
      ? explainOthers(others, "Skip moves it on without counting as done.")
      : null,
    latest,
    moving: movingLine(todo),
  };
}

function primaryOf(
  todo: Todo,
  complete: { dueOn: string } | null,
  latest: TodoSheetView["latest"],
): TodoSheetView["primary"] {
  if (!todo.repeat) {
    return { kind: "button", title: todo.done ? "Mark not done" : "Mark done", sub: null };
  }
  if (complete) {
    return { kind: "button", title: "Mark done", sub: `Next due ${shortDate(complete.dueOn)}` };
  }
  return {
    kind: "done",
    // Skipped where it's a day later already, it can't be ticked for today
    title: todo.lastMove?.skipped ? "Skipped" : "Done today",
    detail: latest?.ticked ? latest.when : "Marking it again changes nothing",
  };
}

function latestMove(
  { repeat, lastMove }: Todo,
  at: { today: string; now: Temporal.Instant; timeZone: string },
): TodoSheetView["latest"] {
  if (!repeat || !lastMove) return null;
  const made = Temporal.Instant.from(lastMove.at);
  if (!canStillUndo(made, at.now)) return null;
  return lastMove.skipped
    ? { ticked: false, what: "You skipped it.", when: momentLabel(made, lastMove.on, at) }
    : {
        ticked: true,
        what: "You marked it done.",
        when:
          lastMove.on === at.today
            ? timeLabel(made, at.timeZone)
            : momentLabel(made, lastMove.on, at),
      };
}

/** The API's limit on a chore's name, which a to-do's can be longer than */
const CHORE_NAME = 60;

function movingLine({ name, repeat, notes, lastDoneOn }: Todo): string {
  const says = [
    `It becomes a ${repeat ? "repeating" : "one-off"} chore for anyone in the household.`,
  ];
  if (name.length > CHORE_NAME) says.push(`Its name is cut to ${CHORE_NAME} characters.`);
  if (notes && lastDoneOn) {
    says.push("Its notes and when it was last done are deleted, after a moment to undo.");
  } else if (notes) {
    says.push("Notes aren't shared: they're deleted, after a moment to undo.");
  } else if (lastDoneOn) says.push("When it was last done isn't kept.");
  return says.join(" ");
}
