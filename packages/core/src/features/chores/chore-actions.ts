import { canPutOff } from "@taskhold/api/chore-schedule";
import { skipTime, tick, type ChoreState } from "@taskhold/api/chore-moves";

import { nextDue } from "../../lib/dates.ts";

import type { Chore } from "./chores.api.ts";
import { scheduleOf } from "./chore-dates.ts";

export type ChoreActions = {
  markDone: { dueOn: string | null } | null;
  skip: { dueOn: string } | null;
  putOff: { dueOn: string } | null;
};

export type ChoreAction = keyof ChoreActions;

export function choreActions(chore: Chore, today: string): ChoreActions {
  const state = choreStateOf(chore);
  const day = Temporal.PlainDate.from(today);
  const done = tick(state, day);
  const skipped = skipTime(state, day);
  return {
    markDone: done.kind === "done" ? { dueOn: done.shownDueOn?.toString() ?? null } : null,
    skip: skipped.kind === "moved" ? { dueOn: skipped.shownDueOn.toString() } : null,
    putOff: canPutOff(state.shown, day) ? { dueOn: day.add({ days: 1 }).toString() } : null,
  };
}

export function choreStateOf(chore: Chore): ChoreState {
  const schedule = scheduleOf(chore);
  return {
    stored: schedule,
    shown: schedule,
    heldFrom: chore.held && chore.heldFrom ? Temporal.PlainDate.from(chore.heldFrom) : null,
    lastFrom: null,
  };
}

export function actionToast(
  chore: Chore,
  action: ChoreAction,
  today: string,
): { message: string; detail?: string } | null {
  const actions = choreActions(chore, today);
  if (action === "markDone") {
    const done = actions.markDone;
    if (!done) return null;
    const detail = chore.repeat && done.dueOn ? nextDue(done.dueOn, today) : undefined;
    return { message: `${chore.name} is done`, detail };
  }
  if (action === "skip") {
    const skipped = actions.skip;
    if (!skipped) return null;
    return { message: `${chore.name} skipped`, detail: nextDue(skipped.dueOn, today) };
  }
  return actions.putOff && { message: `${chore.name} moved to tomorrow` };
}
