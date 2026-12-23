// What the dock's field makes of what's typed: how it'll be read, what's on the list already, and
// on the overview, the list it names or could make. Pure; ShopDock.tsx only draws it.
import { foldName, itemKey, parseEntry, type Entry } from "./item-entry.ts";
import { splitEntries } from "./several-items.ts";
import type { ShoppingItem } from "./shopping.api.ts";

/** How many items on the list the card names before it counts the rest */
const MATCHES_SHOWN = 3;

export type Typed = {
  /** One line per item, as sendLines takes them */
  lines: string[];
  /** The one item typed; null when there are none or several */
  entry: Entry | null;
  /** The several items typed; empty for one or none */
  several: Entry[];
  /** Waiting items that match the one typed, closest first */
  onList: ShoppingItem[];
  /** How many more match */
  moreOnList: number;
  /** The first of them is the very thing typed, so adding it asks what to do instead */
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

/**
 * The waiting items whose name has a word starting with what's typed, closest first: the same thing,
 * then names starting with it. Nothing for a single letter, which half the list would match.
 */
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

/** The list called `name`, ignoring case, accents and spacing */
export function listNamed<List extends { name: string }>(
  lists: readonly List[],
  name: string,
): List | undefined {
  const wanted = foldName(name);
  return wanted === "" ? undefined : lists.find((list) => foldName(list.name) === wanted);
}

export type ListOffer<List> = { kind: "open"; list: List } | { kind: "make"; name: string };

/**
 * What the overview's field offers besides adding an item, since what's typed there may be a list's
 * name: opening the list called that, or making it. Nothing for several things, or with an amount.
 */
export function listOffer<List extends { name: string }>(
  { entry }: Pick<Typed, "entry">,
  lists: readonly List[],
): ListOffer<List> | null {
  if (!entry || entry.quantity !== null || entry.name.length > MAX_LIST_NAME) return null;
  const list = listNamed(lists, entry.name);
  return list ? { kind: "open", list } : { kind: "make", name: entry.name };
}

/** The API's limit on a list's name */
export const MAX_LIST_NAME = 60;
