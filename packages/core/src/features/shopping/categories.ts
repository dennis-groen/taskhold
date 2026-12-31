import { AISLES, type Aisle } from "@taskhold/api/shopping-aisles";

import { remember } from "../../lib/remember.ts";

import { GROCERY_WORDS } from "./grocery-words.ts";

export const CATEGORIES = AISLES;

export type Category = Aisle;

const OVERRIDES = new Map<string, Category>([
  ["frozen", "Frozen"],
  ["canned", "Pantry"],
  ["tinned", "Pantry"],
  ["dried", "Pantry"],
]);

type Phrase = { words: string[]; category: Category };

const PHRASES: Phrase[] = CATEGORIES.flatMap((category) =>
  category === "Other"
    ? []
    : GROCERY_WORDS[category].map((phrase) => ({ words: tokens(phrase), category })),
);

const REMEMBERED_NAMES = 2_000;

export const categorize = remember(workOutCategory, REMEMBERED_NAMES);

function workOutCategory(name: string): Category {
  const words = tokens(name);
  for (const word of words) {
    const override = OVERRIDES.get(word);
    if (override) return override;
  }

  let best: (Match & { category: Category }) | null = null;
  for (const phrase of PHRASES) {
    const match = lastMatch(words, phrase.words);
    if (match && (!best || beats(match, best))) best = { ...match, category: phrase.category };
  }
  return best?.category ?? "Other";
}

function tokens(text: string): string[] {
  return text
    .normalize("NFD")
    .replaceAll(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);
}

type Match = { length: number; end: number; exact: boolean };

function beats(a: Match, b: Match): boolean {
  if (a.length !== b.length) return a.length > b.length;
  if (a.end !== b.end) return a.end > b.end;
  return a.exact && !b.exact;
}

function lastMatch(words: string[], phrase: string[]): Match | null {
  for (let start = words.length - phrase.length; start >= 0; start--) {
    const found = words.slice(start, start + phrase.length);
    if (found.every((word, offset) => sameWord(word, phrase[offset] ?? ""))) {
      return {
        length: phrase.length,
        end: start + phrase.length,
        exact: found.every((word, offset) => word === phrase[offset]),
      };
    }
  }
  return null;
}

function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const forms = singulars(a);
  return singulars(b).some((form) => forms.includes(form));
}

function singulars(word: string): string[] {
  const forms = [word];
  const add = (form: string) => {
    if (form.length >= 3) forms.push(form);
  };
  if (word.endsWith("ies")) add(`${word.slice(0, -3)}y`);
  if (word.endsWith("ves")) add(`${word.slice(0, -3)}f`);
  if (word.endsWith("es")) add(word.slice(0, -2));
  if (word.endsWith("s")) add(word.slice(0, -1));
  return forms;
}
