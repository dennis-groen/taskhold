import type { ChoreSchedule } from "@taskhold/api/chore-schedule";

import { ruleOf } from "../../lib/repeat-rules.ts";
import { firstName, type PersonSummary } from "../../lib/shared-with.ts";

import type { Chore } from "./chores.api.ts";

export function scheduleOf({
  repeat,
  dueOn,
  lastCompletion,
}: Pick<Chore, "repeat" | "dueOn" | "lastCompletion">): ChoreSchedule {
  return {
    repeat: repeat && ruleOf(repeat),
    dueOn: dueOn === null ? null : Temporal.PlainDate.from(dueOn),
    last: lastCompletion && {
      on: Temporal.PlainDate.from(lastCompletion.completedOn),
      skipped: lastCompletion.skipped,
    },
  };
}

export function heldUntil(chore: { assignee: PersonSummary | null }, viewerId: string): string {
  return `Waits until ${whoIsBack(chore, viewerId)}`;
}

export function whoIsBack(chore: { assignee: PersonSummary | null }, viewerId: string): string {
  if (!chore.assignee) return "you're all back";
  if (chore.assignee.id === viewerId) return "you're back";
  return `${firstName(chore.assignee.name)}'s back`;
}
