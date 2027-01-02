import { draftOf, type RepeatDraft } from "../../lib/repeat-and-due.ts";

import type { TodoInput } from "./todos.api.ts";

export type TodoDraft = { when: RepeatDraft; notes: string };

export function todoDraftOf({
  repeat,
  dueOn,
  notes,
}: {
  repeat?: TodoInput["repeat"];
  dueOn: string | null;
  notes: string | null;
}): TodoDraft {
  return { when: draftOf({ repeat: repeat ?? null, dueOn }), notes: notes ?? "" };
}

export function todoInputOf(name: string, { when, notes }: TodoDraft) {
  return {
    name: name.trim(),
    notes: notes.trim() || null,
    dueOn: when.dueOn,
    repeat: when.repeat,
  } satisfies TodoInput;
}
