import { firstName, namesList, type PersonSummary } from "../../lib/shared-with.ts";

export type AddKind = "item" | "chore" | "todo";

type Words = { title: string; placeholder: string; nameless: string; longest: number };

export const ADD_WORDS: Record<AddKind, Words> = {
  item: {
    title: "Item",
    placeholder: "2 milk, bread",
    nameless: "Write what to get.",
    longest: 1_000,
  },
  chore: {
    title: "Chore",
    placeholder: "Take out the bins",
    nameless: "Give the chore a name.",
    longest: 60,
  },
  todo: {
    title: "To-do",
    placeholder: "Call the dentist",
    nameless: "Write what you need to do.",
    longest: 100,
  },
};

const FIRST_KIND: Partial<Record<string, AddKind>> = { chores: "chore", todos: "todo" };

export function firstKind(page: string): AddKind {
  return FIRST_KIND[page] ?? "item";
}

export function nameProblem(kind: AddKind, typed: string): string | null {
  const { nameless, longest, title } = ADD_WORDS[kind];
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
  page: string,
  {
    kind,
    dueOn,
    assigneeId = null,
  }: { kind: "chore" | "todo"; dueOn: string | null; assigneeId?: string | null },
  { viewerId, today }: { viewerId: string; today: string },
): boolean {
  if (page !== "today") return firstKind(page) === kind;
  const yours = assigneeId === null || assigneeId === viewerId;
  return yours && dueOn !== null && dueOn <= today;
}
