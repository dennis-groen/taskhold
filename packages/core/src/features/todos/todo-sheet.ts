import {
  CHORE_NAME_LENGTH,
  choreFromTodo,
  type ChoreFromTodo,
} from "@taskhold/api/chore-from-todo";

import { momentLabel, pastDateLabel, shortDate, timeLabel } from "../../lib/dates.ts";
import { repeatLabel } from "../../lib/repeat-rules.ts";
import {
  capitalised,
  dueFact,
  explainOthers,
  otherActions,
  type OtherAction,
} from "../../lib/sheet-words.ts";
import { canStillUndo } from "../../lib/undo-window.ts";

import { todoActions } from "./todo-actions.ts";
import type { Todo } from "./todos.api.ts";

export type TodoSheetView = {
  facts: {
    due: { text: string; late: boolean };
    repeat: string;
    lastDone: string;
  } | null;
  primary:
    | { kind: "button"; title: string; sub: string | null }
    | { kind: "done"; title: string; detail: string };
  others: OtherAction[];
  explainer: string | null;
  latest: { ticked: boolean; what: string; when: string } | null;
  moving: string;
};

export function todoSheet(
  todo: Todo,
  at: {
    today: string;
    now: Temporal.Instant;
    timeZone: string;
    shareNotes?: boolean;
  },
): TodoSheetView {
  const { today } = at;
  const actions = todoActions(todo, today);
  const others = otherActions(actions);
  const latest = latestMove(todo, at);
  const move = choreMove(todo, at.shareNotes ?? false);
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
    moving: move === "notes-changed" ? "" : movingLine(todo, move),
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

export function choreMove(
  { name, notes, lastDoneOn }: Todo,
  shareNotes: boolean,
): ReturnType<typeof choreFromTodo> {
  const sharedNotes = shareNotes ? (notes ?? undefined) : undefined;
  return choreFromTodo({ name, notes, lastDoneOn: lastDoneOn ?? null }, sharedNotes);
}

function movingLine({ repeat }: Todo, { notes, loses }: ChoreFromTodo): string {
  const says = [
    `It becomes a ${repeat ? "repeating" : "one-off"} chore for anyone in the household.`,
  ];
  if (loses.nameCut) says.push(`Its name is cut to ${CHORE_NAME_LENGTH} characters.`);
  if (notes !== null) says.push("Everyone in it can read the notes.");
  if (loses.notes && loses.lastDone) {
    says.push("Its notes and when it was last done are deleted, after a moment to undo.");
  } else if (loses.notes) {
    says.push("Notes aren't shared: they're deleted, after a moment to undo.");
  } else if (loses.lastDone) says.push("When it was last done isn't kept.");
  return says.join(" ");
}
