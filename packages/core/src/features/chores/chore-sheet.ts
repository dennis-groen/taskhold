import { momentLabel, pastDateLabel, shortDate } from "../../lib/dates.ts";
import {
  capitalised,
  dueFact,
  explainOthers,
  otherActions,
  type OtherAction,
} from "../../lib/sheet-words.ts";
import { youOrFirstName, type PersonSummary } from "../../lib/shared-with.ts";
import { canStillUndo } from "../../lib/undo-window.ts";
import { repeatLabel } from "../../lib/repeat-rules.ts";

import { choreActions } from "./chore-actions.ts";
import { heldUntil, whoIsBack } from "./chore-dates.ts";
import type { Chore, ChoreDetail } from "./chores.api.ts";

type Completion = ChoreDetail["history"][number];

export type ChoreSheetView = {
  facts: {
    due: { text: string; late: boolean };
    repeat: string;
    assignee: string;
    lastDone: string;
  };
  held: string | null;
  primary:
    | { kind: "markDone"; sub: string | null }
    | { kind: "done"; title: string; detail?: string };
  others: OtherAction[];
  explainer: string | null;
  history: ChoreHistoryLine[] | null;
};

export type ChoreHistoryLine = {
  id: string;
  person: { name: string } | null;
  line: string;
  when: string;
  undoable: boolean;
};

export function choreSheet(
  chore: Chore,
  at: {
    history: readonly Completion[] | undefined;
    viewerId: string;
    today: string;
    now: Temporal.Instant;
    timeZone: string;
  },
): ChoreSheetView {
  const { history, viewerId, today } = at;
  const actions = choreActions(chore, today);
  const others = otherActions(actions);

  return {
    facts: {
      due: chore.done ? { text: "Done", late: false } : dueFact(chore.dueOn, today),
      repeat: chore.repeat ? repeatLabel(chore.repeat) : "Once",
      assignee: chore.assignee ? who(chore.assignee, viewerId) : "Anyone",
      lastDone: lastDoneLabel(chore, history, today),
    },
    held:
      chore.held && !chore.done && chore.dueOn
        ? `${heldUntil(chore, viewerId)}. Anyone at home can still do it.`
        : null,
    primary: actions.markDone
      ? { kind: "markDone", sub: markDoneSub(chore, actions.markDone.dueOn, viewerId) }
      : { kind: "done", ...doneNote(chore, today) },
    others,
    explainer: explainOthers(
      others,
      "Skip moves it on to its next time and says so in the history.",
    ),
    history: history ? historyLines(history, at) : null,
  };
}

function markDoneSub(chore: Chore, dueOn: string | null, viewerId: string): string | null {
  if (!dueOn) return null;
  const back = chore.held && dueOn === chore.dueOn ? `, when ${whoIsBack(chore, viewerId)}` : "";
  return `Next due ${shortDate(dueOn)}${back}`;
}

function doneNote(chore: Chore, today: string): { title: string; detail?: string } {
  if (chore.done && chore.lastCompletion) {
    return { title: `Done ${pastDateLabel(chore.lastCompletion.completedOn, today)}` };
  }
  const newest = chore.lastCompletion;
  if (newest && newest.completedOn > today) {
    return {
      title: newest.skipped ? "Skipped already" : "Done already",
      detail: `On ${shortDate(newest.completedOn)}, where it's a day ahead`,
    };
  }
  return { title: "Done today", detail: "Marking it again changes nothing" };
}

function lastDoneLabel(
  chore: Chore,
  history: readonly Completion[] | undefined,
  today: string,
): string {
  const newest = chore.lastCompletion;
  if (!newest) return "Not yet";
  const done = newest.skipped ? history?.find((entry) => !entry.skipped) : newest;
  if (done) return capitalised(pastDateLabel(done.completedOn, today));
  return history ? "Not yet" : "Skipped last time";
}

function historyLines(
  history: readonly Completion[],
  at: { viewerId: string; today: string; now: Temporal.Instant; timeZone: string },
): ChoreHistoryLine[] {
  return history.map((completion, index) => {
    const made = Temporal.Instant.from(completion.createdAt);
    const person = completion.completedBy;
    return {
      id: completion.id,
      person: person && { name: person.name },
      line: `${who(person, at.viewerId)} ${completion.skipped ? "skipped it." : "marked it done."}`,
      when: momentLabel(made, completion.completedOn, at),
      undoable: index === 0 && canStillUndo(made, at.now),
    };
  });
}

function who(person: PersonSummary | null, viewerId: string): string {
  return person ? youOrFirstName(person, viewerId) : "Someone who left";
}
