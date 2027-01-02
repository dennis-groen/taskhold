import { draftOf, pickDue, type RepeatDraft } from "../../lib/repeat-and-due.ts";
import { fixedDueOn, sameRepeat } from "../../lib/repeat-rules.ts";

import { ADD_WORDS, firstKind, type AddKind, type AddPage } from "./add-thing.ts";

type TodoDetails = { when: RepeatDraft; notes: string };
type ChoreDetails = TodoDetails & { assigneeId: string | null };

export type AddDraft = {
  kind: AddKind;
  text: string;
  asked: string;
  chore: ChoreDetails;
  todo: TodoDetails;
  page: AddPage;
  day: string;
  over: boolean;
};

export function newDraft(page: AddPage, today: string): AddDraft {
  return {
    kind: firstKind(page),
    text: "",
    asked: "",
    chore: { assigneeId: null, when: draftOf({ repeat: null, dueOn: today }), notes: "" },
    todo: { when: draftOf({ repeat: null, dueOn: page === "today" ? today : null }), notes: "" },
    page,
    day: today,
    over: false,
  };
}

export function openedDraft(draft: AddDraft, page: AddPage, today: string): AddDraft {
  return unfinishedWords(draft) === null ? newDraft(page, today) : draft;
}

export function keptDraft(draft: AddDraft): AddDraft {
  return { ...draft, text: wordsIn(draft), asked: "" };
}

export function unfinishedWords(draft: AddDraft): string | null {
  if (draft.over) return null;
  const words = wordsIn(draft).trim();
  if (words) return words;
  return detailsChanged(draft) ? `New ${ADD_WORDS[draft.kind].title.toLowerCase()}` : null;
}

export function draftOnDay(draft: AddDraft, today: string): AddDraft {
  if (draft.day === today) return draft;
  const { chore, todo, day } = draft;
  return {
    ...draft,
    chore: { ...chore, when: movedOn(chore.when, day, today) },
    todo: { ...todo, when: movedOn(todo.when, day, today) },
    day: today,
  };
}

function movedOn(when: RepeatDraft, from: string, today: string): RepeatDraft {
  const { repeat, dueOn } = when;
  const passed = dueOn !== null && dueOn >= from && dueOn < today;
  if (!passed) return when;
  return pickDue(when, repeat?.kind === "fixed" ? fixedDueOn(repeat, null, today) : today, today);
}

function wordsIn({ text, asked }: AddDraft): string {
  return text.trim() ? text : asked;
}

function detailsChanged({ kind, chore, todo, page, day }: AddDraft): boolean {
  const fresh = newDraft(page, day);
  if (kind === "item") return false;
  if (kind === "todo") return !sameDetails(todo, fresh.todo);
  return chore.assigneeId !== null || !sameDetails(chore, fresh.chore);
}

function sameDetails(one: TodoDetails, other: TodoDetails): boolean {
  return (
    one.notes.trim() === other.notes.trim() &&
    one.when.dueOn === other.when.dueOn &&
    sameRepeat(one.when.repeat, other.when.repeat)
  );
}
