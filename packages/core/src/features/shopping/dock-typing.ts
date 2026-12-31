import { foldName, itemKey, parseEntry, type Entry } from "./item-entry.ts";
import { splitEntries } from "./several-items.ts";
import type { ShoppingItem } from "./shopping.api.ts";

const MATCHES_SHOWN = 3;

export type Typed = {
  lines: string[];
  entry: Entry | null;
  several: Entry[];
  onList: ShoppingItem[];
  moreOnList: number;
  same: boolean;
};

export function readTyped(typed: string, items: readonly ShoppingItem[]): Typed {
  const lines = splitEntries(typed);
  const entries = lines.map((line) => parseEntry(line));
  const [only] = entries;
  const entry = entries.length === 1 && only ? only : null;
  const matches = entry ? matchingWaiting(items, entry.name) : [];
  return {
    lines,
    entry,
    several: entry ? [] : entries,
    onList: matches.slice(0, MATCHES_SHOWN),
    moreOnList: Math.max(0, matches.length - MATCHES_SHOWN),
    same:
      entry !== null &&
      matches[0] !== undefined &&
      itemKey(matches[0].name) === itemKey(entry.name),
  };
}

function matchingWaiting<Item extends { name: string; checked: boolean }>(
  items: readonly Item[],
  typed: string,
): Item[] {
  const query = foldName(typed);
  if (query.length < 2) return [];
  const key = itemKey(typed);
  const rank = (item: Item): number | null => {
    const name = foldName(item.name);
    if (itemKey(item.name) === key) return 0;
    if (name.startsWith(query)) return 1;
    return name.split(/[\s-]+/u).some((word) => word.startsWith(query)) ? 2 : null;
  };
  return items
    .flatMap((item) => {
      const at = item.checked ? null : rank(item);
      return at === null ? [] : [{ item, at }];
    })
    .toSorted((a, b) => a.at - b.at)
    .map(({ item }) => item);
}

export function listNamed<List extends { name: string }>(
  lists: readonly List[],
  name: string,
): List | undefined {
  const wanted = foldName(name);
  return wanted === "" ? undefined : lists.find((list) => foldName(list.name) === wanted);
}

export type ListOffer<List> = { kind: "open"; list: List } | { kind: "make"; name: string };

export function listOffer<List extends { name: string }>(
  { entry }: Pick<Typed, "entry">,
  lists: readonly List[],
): ListOffer<List> | null {
  if (!entry || entry.quantity !== null || entry.name.length > MAX_LIST_NAME) return null;
  const list = listNamed(lists, entry.name);
  return list ? { kind: "open", list } : { kind: "make", name: entry.name };
}

export const MAX_LIST_NAME = 60;
