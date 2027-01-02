export type Starter = "list" | "chore" | "invite";

const ENOUGH_TO_START = 2;

export function startersLeft(has: { lists: number; chores: number; people: number }): Starter[] {
  const starters: { starter: Starter; done: boolean }[] = [
    { starter: "list", done: has.lists > 0 },
    { starter: "chore", done: has.chores > 0 },
    { starter: "invite", done: has.people > 1 },
  ];
  const left = starters.filter(({ done }) => !done);
  if (starters.length - left.length >= ENOUGH_TO_START) return [];
  return left.map(({ starter }) => starter);
}
