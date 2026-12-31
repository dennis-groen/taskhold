import { draftOf, type RepeatDraft } from "../../lib/repeat-and-due.ts";
import type { RepeatInput } from "../../lib/repeat-rules.ts";

import type { Chore, ChoreInput } from "./chores.api.ts";

export function clearsHistory(
  chore: Pick<Chore, "repeat" | "lastCompletion">,
  repeat: RepeatInput | null,
): boolean {
  return chore.repeat !== null && repeat === null && chore.lastCompletion !== null;
}

export type ChoreDraft = { assigneeId: string | null; when: RepeatDraft; notes: string };

export function choreDraftOf({
  assigneeId,
  repeat,
  dueOn,
  notes,
}: Omit<ChoreInput, "name">): ChoreDraft {
  return { assigneeId, when: draftOf({ repeat, dueOn }), notes: notes ?? "" };
}

export function choreInputOf(name: string, { assigneeId, when, notes }: ChoreDraft): ChoreInput {
  return {
    name: name.trim(),
    notes: notes.trim() || null,
    repeat: when.repeat,
    dueOn: when.dueOn,
    assigneeId,
  };
}
