import { dueGroup } from "./dates.ts";

export function clearsTheLast<T>(items: readonly T[], item: T, due: (item: T) => boolean) {
  return due(item) && items.filter(due).length === 1;
}

export function dueBy(today: string) {
  return (thing: { done: boolean; dueOn: string | null }) =>
    !thing.done && ["overdue", "today"].includes(dueGroup(thing.dueOn, today));
}
