// Chore dates as the web app shows them. The schedule rules themselves come from the API
// (@taskhold/api/chore-schedule), repeat rules in words live in lib/repeat-rules.ts, and general
// date helpers (due groups and labels) in lib/dates.ts.
import type { ChoreSchedule } from "@taskhold/api/chore-schedule";

import { ruleOf } from "@/lib/repeat-rules.ts";
import { firstName, type PersonSummary } from "@/lib/shared-with.ts";

import type { Chore } from "./chores.api.ts";

/** A chore as the schedule rules see it: its dates as calendar days instead of the API's text */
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

/**
 * A held chore's line (GLOSSARY.md: Held): whose return it waits for. "Waits until you're back",
 * "Waits until Sam's back", or for a chore nobody is assigned to, "Waits until you're all back"
 */
export function heldUntil(chore: { assignee: PersonSummary | null }, viewerId: string): string {
  return `Waits until ${whoIsBack(chore, viewerId)}`;
}

/** "you're back", "Sam's back" or "you're all back": the return a held chore waits for */
export function whoIsBack(chore: { assignee: PersonSummary | null }, viewerId: string): string {
  if (!chore.assignee) return "you're all back";
  if (chore.assignee.id === viewerId) return "you're back";
  return `${firstName(chore.assignee.name)}'s back`;
}
