import { CHORE_NAME_LENGTH } from "@taskhold/api/chore-from-todo";

import { firstName, namesList, type PersonSummary } from "../../lib/shared-with.ts";

export type AddKind = "item" | "chore" | "todo";
export type AddTask = Exclude<AddKind, "item">;
export type AddPage = "today" | "chores" | "todos";

type Words = { title: string; placeholder: string; nameless: string };

export const ADD_WORDS: Record<AddKind, Words> = {
  item: {
    title: "Item",
    placeholder: "2 milk, bread",
    nameless: "Write what to get.",
  },
  chore: {
    title: "Chore",
    placeholder: "Take out the bins",
    nameless: "Give the chore a name.",
  },
  todo: {
    title: "To-do",
    placeholder: "Call the dentist",
    nameless: "Write what you need to do.",
  },
};

export const TASK_WORDS: Record<AddTask, { longest: number; added: string }> = {
  chore: { longest: CHORE_NAME_LENGTH, added: "Added to Chores" },
  todo: { longest: 100, added: "Added to To-dos" },
};

const FIRST_KIND = { today: "item", chores: "chore", todos: "todo" } as const;

export function firstKind(page: AddPage): AddKind {
  return FIRST_KIND[page];
}

export function nameProblem(kind: AddTask, typed: string): string | null {
  const { nameless, title } = ADD_WORDS[kind];
  const { longest } = TASK_WORDS[kind];
  const { length } = typed.trim();
  if (length === 0) return nameless;
  if (length <= longest) return null;
  return `That's too long for a ${title.toLowerCase()}: ${longest} letters at most.`;
}

export function whoWillSee(
  kind: AddKind,
  { others, inTheShop }: { others: readonly PersonSummary[]; inTheShop: readonly PersonSummary[] },
): string {
  if (kind === "todo") return "Only you will see it";
  if (kind === "item" && inTheShop.length > 0) {
    return `${firstNames(inTheShop)} ${inTheShop.length === 1 ? "sees" : "see"} it in the shop`;
  }
  return others.length > 0 ? `${firstNames(others)} will see it` : "Everyone who joins will see it";
}

function firstNames(people: readonly PersonSummary[]): string {
  return namesList(people.map(({ name }) => firstName(name)));
}

export function showsOn(
  page: AddPage,
  { kind, dueOn, assigneeId }: { kind: AddTask; dueOn: string | null; assigneeId: string | null },
  { viewerId, today }: { viewerId: string; today: string },
): boolean {
  if (page !== "today") return firstKind(page) === kind;
  const yours = assigneeId === null || assigneeId === viewerId;
  return yours && dueOn !== null && dueOn <= today;
}
