// A chore while it's being added or changed, and what saving it would clear. Its repeat rule and
// due date change together by lib/repeat-and-due.ts.
import { draftOf, type RepeatDraft } from "@/lib/repeat-and-due.ts";
import type { RepeatInput } from "@/lib/repeat-rules.ts";

import type { Chore, ChoreInput } from "./chores.api.ts";

/**
 * Whether saving `repeat` would clear the chore's history. The API does so when a repeating chore
 * becomes a one-off, since a one-off with a done in its history would be done already.
 */
export function clearsHistory(
  chore: Pick<Chore, "repeat" | "lastCompletion">,
  repeat: RepeatInput | null,
): boolean {
  return chore.repeat !== null && repeat === null && chore.lastCompletion !== null;
}

/** Everything about a chore but its name, while it's being added or changed */
export type ChoreDraft = { assigneeId: string | null; when: RepeatDraft };

export function choreDraftOf({
  assigneeId,
  repeat,
  dueOn,
}: Pick<ChoreInput, "assigneeId" | "repeat" | "dueOn">): ChoreDraft {
  return { assigneeId, when: draftOf({ repeat, dueOn }) };
}
