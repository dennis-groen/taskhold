import { draftOf, type RepeatDraft } from "@/lib/repeat-and-due.ts";
import type { RepeatInput } from "@/lib/repeat-rules.ts";

import type { Chore, ChoreInput } from "./chores.api.ts";

export function clearsHistory(
  chore: Pick<Chore, "repeat" | "lastCompletion">,
  repeat: RepeatInput | null,
): boolean {
  return chore.repeat !== null && repeat === null && chore.lastCompletion !== null;
}

export type ChoreDraft = { assigneeId: string | null; when: RepeatDraft };

export function choreDraftOf({
  assigneeId,
  repeat,
  dueOn,
}: Pick<ChoreInput, "assigneeId" | "repeat" | "dueOn">): ChoreDraft {
  return { assigneeId, when: draftOf({ repeat, dueOn }) };
}
