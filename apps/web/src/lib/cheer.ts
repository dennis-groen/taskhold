import { dueGroup } from "./dates.ts";

/**
 * Whether ticking off `item` clears the last of what's due among `items`, the moment the slab
 * cheers for (`cheer` in AreaHeader.tsx). `due` says what counts: an unticked shopping item, a
 * chore or to-do due today or before. Untouched by housemates' ticks, which arrive on their own.
 */
export function clearsTheLast<T>(items: readonly T[], item: T, due: (item: T) => boolean) {
  return due(item) && items.filter(due).length === 1;
}

/** Not done, and due today or overdue */
export function dueBy(today: string) {
  return (thing: { done: boolean; dueOn: string | null }) =>
    !thing.done && ["overdue", "today"].includes(dueGroup(thing.dueOn, today));
}
