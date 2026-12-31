const MAX_QUANTITY = 20;

const NUMBER = String.raw`(?:\d+(?:[.,]\d+)?|[½¼¾])`;

const MEASURES = [
  "g",
  "gr",
  "grams?",
  "kg",
  "kilos?",
  "mg",
  "ml",
  "cl",
  "dl",
  "l",
  "ltr",
  "lit(?:re|er)s?",
  "lbs?",
  "oz",
].join("|");

const UNITS = [
  MEASURES,
  "packs?",
  "packets?",
  "bags?",
  "tins?",
  "cans?",
  "bottles?",
  "jars?",
  "box(?:es)?",
  "cartons?",
  "tubs?",
  "dozen",
  "loaf",
  "loaves",
  "bunch(?:es)?",
  "heads?",
  "pieces?",
  "pcs",
  "rolls?",
  "slices?",
  "bars?",
].join("|");

const LEADING = new RegExp(
  String.raw`^(${NUMBER}(?:\s*(?:${UNITS})\b\.?)?)\s*(?:[x×](?=\s))?\s+(?:of\s+)?(.+)$`,
  "iu",
);
const TRAILING_COUNT = /^(.+?)\s+(?:[x×]\s*(\d+)|(\d+)\s*[x×])$/iu;
const TRAILING_AMOUNT = new RegExp(String.raw`^(.+?)\s+(${NUMBER}\s*(?:${UNITS})\.?)$`, "iu");
const MEASURE_ONLY = new RegExp(String.raw`^(?:${MEASURES})\.?$`, "iu");

const AMOUNT_ONLY = new RegExp(String.raw`^${NUMBER}(?:\s*(?:${UNITS})\.?)?$`, "iu");

export type Entry = { name: string; quantity: string | null };

const SPLITS: ((name: string) => [rawName: string, rawQuantity: string] | null)[] = [
  (name) => {
    const match = LEADING.exec(name);
    return match?.[1] && match[2] ? [match[2], match[1]] : null;
  },
  (name) => {
    const match = TRAILING_COUNT.exec(name);
    return match?.[1] ? [match[1], match[2] ?? match[3] ?? ""] : null;
  },
  (name) => {
    const match = TRAILING_AMOUNT.exec(name);
    return match?.[1] && match[2] ? [match[1], match[2]] : null;
  },
];

export function parseEntry(typedName: string, typedQuantity: string | null = null): Entry {
  const name = typedName.trim();
  const quantity = typedQuantity?.trim() || null;
  if (quantity) return { name, quantity };

  for (const split of SPLITS) {
    const parts = split(name);
    const found = parts && entry(...parts);
    if (found) return found;
  }
  return { name, quantity: null };
}

export function isAmount(text: string): boolean {
  return AMOUNT_ONLY.test(text);
}

function entry(rawName: string, rawQuantity: string): Entry | null {
  const name = rawName.trim();
  const quantity = rawQuantity.trim();
  if (!/\p{L}/u.test(name) || MEASURE_ONLY.test(name)) return null;
  if (quantity === "" || quantity.length > MAX_QUANTITY) return null;
  return { name, quantity: quantity === "1" ? null : quantity };
}

export function findWaiting<Item extends { name: string; checked: boolean }>(
  items: readonly Item[],
  name: string,
): Item | undefined {
  const wanted = itemKey(name);
  return items.find((item) => !item.checked && itemKey(item.name) === wanted);
}

export function findOnList<Item extends { name: string; checked: boolean }>(
  items: readonly Item[],
  name: string,
): Item | undefined {
  const wanted = itemKey(name);
  return findWaiting(items, name) ?? items.find((item) => itemKey(item.name) === wanted);
}

export function foldName(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function itemKey(name: string): string {
  const folded = foldName(name);
  const space = folded.lastIndexOf(" ");
  return folded.slice(0, space + 1) + singular(folded.slice(space + 1));
}

function singular(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.endsWith("oes")) return word.slice(0, -2);
  if (word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

export function waitingOn<Item extends { name: string; checked: boolean }>(
  items: readonly Item[] = [],
) {
  const openByKey = new Map<string, Item>();
  let openCount = 0;
  for (const item of items) {
    if (item.checked) continue;
    openCount++;
    const key = itemKey(item.name);
    if (!openByKey.has(key)) openByKey.set(key, item);
  }
  return { openByKey, openCount };
}
