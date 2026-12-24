// What a chore's sheet says and offers: its four facts, the held line, Mark done or what stands in
// for it, Skip this time and Put off, and the history. Pure, with the moment passed in, so every
// rule the sheet reads by lives here and is tested here. What can be done comes from choreActions.
import { daysBetween, pastDateLabel, rowDueLabel, shortDate } from "@/lib/dates.ts";
import { youOrFirstName, type PersonSummary } from "@/lib/shared-with.ts";

import { choreActions } from "./chore-actions.ts";
import { heldUntil, repeatLabel, whoIsBack } from "./chore-dates.ts";
import type { Chore, ChoreDetail } from "./chores.api.ts";

type Completion = ChoreDetail["history"][number];

export type ChoreSheetView = {
  facts: {
    /** "Done", "Today", "Tomorrow", "3 days late", "No date"; late when it's past its date */
    due: { text: string; late: boolean };
    /** How it repeats, or "Once" */
    repeat: string;
    /** "Anyone", "You", a first name, or "Someone who left" */
    assignee: string;
    lastDone: string;
  };
  /** "Waits until Sam's back. Anyone at home can still do it.", or null */
  held: string | null;
  /** Mark done with its sub ("Next due Tue 29 Dec, when you're back"), or what stands in for it */
  primary:
    | { kind: "markDone"; sub: string | null }
    | { kind: "done"; title: string; detail?: string };
  /** Skip this time and Put off, in that order, only those offered */
  others: { action: "skip" | "putOff"; title: string; sub: string }[];
  /** The explainer under them, or null when neither is offered */
  explainer: string | null;
  /** Newest first; null while the history loads */
  history: ChoreHistoryLine[] | null;
};

export type ChoreHistoryLine = {
  id: string;
  /** Who did it, for their mark; null for someone who left */
  person: { name: string } | null;
  /** "You marked it done.", "Someone who left skipped it." */
  line: string;
  /** "Today, 08:14" */
  when: string;
  undoable: boolean;
};

/** Everything `chore`'s sheet shows on `at.today`, with its history (newest first) */
export function choreSheet(
  chore: Chore,
  at: {
    /** Newest first; undefined while loading */
    history: readonly Completion[] | undefined;
    viewerId: string;
    /** YYYY-MM-DD, the device's date */
    today: string;
    /** For the undo window */
    now: Temporal.Instant;
    /** For the history's times */
    timeZone: string;
  },
): ChoreSheetView {
  const { history, viewerId, today } = at;
  const actions = choreActions(chore, today);
  const others: ChoreSheetView["others"] = [];
  if (actions.skip) {
    others.push({
      action: "skip",
      title: "Skip this time",
      sub: `Next due ${shortDate(actions.skip.dueOn)}`,
    });
  }
  if (actions.putOff) others.push({ action: "putOff", title: "Put off", sub: "Due tomorrow" });
  const explainer = [
    actions.skip && "Skip moves it on to its next time and says so in the history.",
    actions.putOff && "Put off only changes the date.",
  ].filter(Boolean);

  return {
    facts: {
      due: dueFact(chore, today),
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
    explainer: explainer.length > 0 ? explainer.join(" ") : null,
    history: history ? historyLines(history, at) : null,
  };
}

function dueFact(chore: Chore, today: string): ChoreSheetView["facts"]["due"] {
  if (chore.done) return { text: "Done", late: false };
  if (!chore.dueOn) return { text: "No date", late: false };
  return {
    text: rowDueLabel(chore.dueOn, today) ?? "Today",
    late: daysBetween(today, chore.dueOn) < 0,
  };
}

/** "Next due Mon 16 Nov", with whose return it still waits for when it's done now */
function markDoneSub(chore: Chore, dueOn: string | null, viewerId: string): string | null {
  if (!dueOn) return null;
  // The same date as now: done now, it still waits for the same return
  const back = chore.held && dueOn === chore.dueOn ? `, when ${whoIsBack(chore, viewerId)}` : "";
  return `Next due ${shortDate(dueOn)}${back}`;
}

/**
 * What stands in for Mark done when marking it again changes nothing: a one-off chore is done for
 * good, on the day it was done; a repeating one was done today
 */
function doneNote(chore: Chore, today: string): { title: string; detail?: string } {
  if (chore.done && chore.lastCompletion) {
    return { title: `Done ${pastDateLabel(chore.lastCompletion.completedOn, today)}` };
  }
  return { title: "Done today", detail: "Marking it again changes nothing" };
}

/**
 * When the chore was last done. The newest entry can be a skip, which isn't doing it, so then the
 * history (newest first) has it; undefined while that hasn't loaded.
 */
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

function capitalised(label: string): string {
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** How long the newest entry in a chore's history can be taken back; after that it stands */
const UNDO_WITHIN = Temporal.Duration.from({ hours: 24 });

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
      when: whenDone(made, completion.completedOn, at),
      // Only the newest, and only for a while
      undoable: index === 0 && Temporal.Duration.compare(at.now.since(made), UNDO_WITHIN) < 0,
    };
  });
}

/** "You", a first name, or "Someone who left" */
function who(person: PersonSummary | null, viewerId: string): string {
  return person ? youOrFirstName(person, viewerId) : "Someone who left";
}

/** "Today, 08:14", "Yesterday, 19:02", "Sat 14 Nov, 10:30" */
function whenDone(
  made: Temporal.Instant,
  completedOn: string,
  { today, timeZone }: { today: string; timeZone: string },
): string {
  const time = made
    .toZonedDateTimeISO(timeZone)
    .toLocaleString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const days = daysBetween(completedOn, today);
  const date = days <= 0 ? "Today" : days === 1 ? "Yesterday" : shortDate(completedOn);
  return `${date}, ${time}`;
}
