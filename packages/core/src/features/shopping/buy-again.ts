import { inAisles, USUAL_AISLES, type Aisles } from "./aisles.ts";
import type { Category } from "./categories.ts";
import { foldName as fold, itemKey } from "./item-entry.ts";
import type { BoughtItem, ShoppingList } from "./shopping.api.ts";

const REGULARS_LIMIT = 12;
const MATCHES_LIMIT = 8;

const JUST_BOUGHT = 0.25;

const RUNNING_LOW = 0.8;
const PAIRED_RUNNING_LOW = 0.5;

const PEAK_LATENESS = 1.5;
const DECAY_AFTER = 2.5;

const TYPING_FLOOR = 0.5;

const LIST_BOOST = 1.25;

const PAIR_BOOST = 3;

const COLD_START_REGULARS = 3;
const COLD_START_LIMIT = 6;
const COLD_START_MIN_HOURS = 2 * 24;
const COLD_START_MAX_HOURS = 30 * 24;

const DAY_HOURS = 24;

export type BuyAgainSuggestion = {
  name: string;
  quantity: string | null;
  variants: string[];
  paired: boolean;
};

type MergedBoughtItem = BoughtItem & { variants: string[] };

export function suggestBuyAgain(
  history: BoughtItem[],
  {
    now,
    typed = "",
    listId,
    onList = [],
    inBasket,
    checkedOnList = [],
  }: {
    now: Temporal.Instant;
    typed?: string;
    listId?: string;
    onList?: readonly string[];
    inBasket?: readonly string[];
    checkedOnList?: readonly string[];
  },
): BuyAgainSuggestion[] {
  const merged = mergeVariants(history);
  const waiting = new Set(onList.map(itemKey));
  const basket = new Set((inBasket ?? onList).map(itemKey));
  const checked = new Set(checkedOnList.map(itemKey));
  const query = fold(typed);

  const belongsToOtherList = (item: MergedBoughtItem) =>
    Boolean(listId && item.listIds.length > 0 && !item.listIds.includes(listId));

  const totalRegulars = merged.filter(
    (item) => item.trips >= 2 && !belongsToOtherList(item),
  ).length;

  const candidates = merged
    .filter((item) => !waiting.has(itemKey(item.name)))
    .map((item) => {
      const isChecked = checked.has(itemKey(item.name));
      const lateness = isChecked ? 0 : howLate(item, now);
      const pairMatches = isChecked
        ? 0
        : item.pairedWith.filter((other) => basket.has(itemKey(other))).length;
      const onThisList = Boolean(listId && item.listIds.includes(listId));
      return {
        item,
        name: item.name,
        isChecked,
        lateness,
        pairMatches,
        otherList: belongsToOtherList(item),
        idleScore:
          idleScore(item.trips, lateness) * (onThisList ? LIST_BOOST : 1) +
          pairMatches * PAIR_BOOST,
        typingScore: typingScore(item.trips, lateness) * (onThisList ? LIST_BOOST : 1),
      };
    });

  if (!query) {
    const regulars = candidates
      .filter(({ isChecked, otherList, lateness, pairMatches }) => {
        if (isChecked || otherList) return false;
        if (lateness !== null && urgency(lateness) >= JUST_BOUGHT) return true;
        return pairMatches > 0 && (lateness === null || lateness >= JUST_BOUGHT);
      })
      .toSorted((a, b) => byScore(a.idleScore, b.idleScore, a.name, b.name))
      .slice(0, REGULARS_LIMIT)
      .map(toSuggestion);

    if (totalRegulars < COLD_START_REGULARS && regulars.length < COLD_START_LIMIT) {
      const picked = new Set(regulars.map((entry) => itemKey(entry.name)));
      const recentOneOffs = candidates
        .filter(({ item, isChecked, otherList }) => {
          if (isChecked || otherList || item.trips !== 1 || picked.has(itemKey(item.name))) {
            return false;
          }
          const ageHours = Temporal.Instant.from(item.lastBoughtAt).until(now).total("hours");
          return ageHours >= COLD_START_MIN_HOURS && ageHours <= COLD_START_MAX_HOURS;
        })
        .toSorted(
          (a, b) =>
            Temporal.Instant.compare(
              Temporal.Instant.from(b.item.lastBoughtAt),
              Temporal.Instant.from(a.item.lastBoughtAt),
            ) || a.name.localeCompare(b.name),
        )
        .slice(0, COLD_START_LIMIT - regulars.length)
        .map(toSuggestion);
      return [...regulars, ...recentOneOffs];
    }

    return regulars;
  }

  return candidates
    .map((candidate) => ({ ...candidate, fit: match(fold(candidate.name), query) }))
    .filter(({ fit }) => fit !== null)
    .toSorted(
      (a, b) =>
        (a.fit ?? 0) - (b.fit ?? 0) || byScore(a.typingScore, b.typingScore, a.name, b.name),
    )
    .slice(0, MATCHES_LIMIT)
    .map(toSuggestion);
}

function toSuggestion({
  item,
  pairMatches,
}: {
  item: MergedBoughtItem;
  pairMatches: number;
}): BuyAgainSuggestion {
  return {
    name: item.name,
    quantity: item.quantity,
    variants: item.variants,
    paired: pairMatches > 0,
  };
}

function mergeVariants(history: BoughtItem[]): MergedBoughtItem[] {
  const byKey = new Map<string, MergedBoughtItem & { quantityTrips: number; quantityAt: string }>();
  for (const raw of history) {
    const item: BoughtItem = {
      ...raw,
      quantity: raw.quantity ?? null,
      listIds: Array.isArray(raw.listIds) ? raw.listIds : [],
      pairedWith: Array.isArray(raw.pairedWith) ? raw.pairedWith : [],
    };
    const key = itemKey(item.name);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        ...item,
        variants: [item.name],
        quantityTrips: item.trips,
        quantityAt: item.lastBoughtAt,
      });
      continue;
    }
    const itemIsNewer =
      Temporal.Instant.compare(
        Temporal.Instant.from(item.lastBoughtAt),
        Temporal.Instant.from(existing.lastBoughtAt),
      ) > 0;
    const itemIsOlder =
      Temporal.Instant.compare(
        Temporal.Instant.from(item.firstBoughtAt),
        Temporal.Instant.from(existing.firstBoughtAt),
      ) < 0;
    const preferItemQuantity =
      item.trips > existing.quantityTrips ||
      (item.trips === existing.quantityTrips &&
        Temporal.Instant.compare(
          Temporal.Instant.from(item.lastBoughtAt),
          Temporal.Instant.from(existing.quantityAt),
        ) > 0);
    const listIds = [...new Set([...existing.listIds, ...item.listIds])];
    const pairedWith = [
      ...new Set(
        [...existing.pairedWith, ...item.pairedWith].filter((other) => itemKey(other) !== key),
      ),
    ];
    const variants = existing.variants.includes(item.name)
      ? existing.variants
      : [...existing.variants, item.name];

    byKey.set(key, {
      name: itemIsNewer ? item.name : existing.name,
      quantity: preferItemQuantity ? item.quantity : existing.quantity,
      trips: existing.trips + item.trips,
      firstBoughtAt: itemIsOlder ? item.firstBoughtAt : existing.firstBoughtAt,
      lastBoughtAt: itemIsNewer ? item.lastBoughtAt : existing.lastBoughtAt,
      listIds,
      pairedWith,
      variants,
      quantityTrips: preferItemQuantity ? item.trips : existing.quantityTrips,
      quantityAt: preferItemQuantity ? item.lastBoughtAt : existing.quantityAt,
    });
  }
  return [...byKey.values()];
}

function match(name: string, query: string): 0 | 1 | null {
  if (name === query) return null;
  if (name.startsWith(query)) return 0;
  return name.split(/[\s-]+/).some((word) => word.startsWith(query)) ? 1 : null;
}

function howLate({ trips, firstBoughtAt, lastBoughtAt }: BoughtItem, now: Temporal.Instant) {
  if (trips < 2) return null;
  const last = Temporal.Instant.from(lastBoughtAt);
  const span = Temporal.Instant.from(firstBoughtAt).until(last).total("hours");
  const gap = Math.max(span / (trips - 1), DAY_HOURS);
  return last.until(now).total("hours") / gap;
}

function lateOrPaired(lateness: number | null, pairMatches: number): boolean {
  if (lateness !== null && urgency(lateness) >= RUNNING_LOW) return true;
  return pairMatches > 0 && (lateness === null || lateness >= PAIRED_RUNNING_LOW);
}

function urgency(lateness: number): number {
  if (lateness < JUST_BOUGHT) return 0;
  if (lateness <= PEAK_LATENESS) return lateness;
  if (lateness <= DECAY_AFTER) return PEAK_LATENESS;
  return PEAK_LATENESS * (DECAY_AFTER / lateness);
}

function idleScore(trips: number, lateness: number | null): number {
  return Math.log2(1 + trips) * (lateness === null ? 0 : urgency(lateness));
}

function typingScore(trips: number, lateness: number | null): number {
  return (
    Math.log2(1 + trips) *
    (lateness === null ? TYPING_FLOOR : Math.max(urgency(lateness), TYPING_FLOOR))
  );
}

export type BuyAgainCatalogItem = {
  name: string;
  quantity: string | null;
  variants: string[];
  trips: number;
  lastBoughtAt: string;
  usualDays: number | null;
  runningLow: boolean;
  paired: boolean;
  onList: boolean;
  checked: boolean;
  forThisList: boolean;
  match: 0 | 1 | 2 | null;
};

export type BuyAgainCatalog = {
  runningLow: BuyAgainCatalogItem[];
  sections: { category: Category | null; items: BuyAgainCatalogItem[] }[];
  hasOtherLists: boolean;
  total: number;
};

export function browseBuyAgain(
  history: BoughtItem[],
  {
    now,
    listId,
    query = "",
    includeOtherLists = false,
    onList = [],
    inBasket,
    checkedOnList = [],
    stickyRunningLowOrder,
    waitingAtOpen,
    aisles = USUAL_AISLES,
  }: {
    now: Temporal.Instant;
    listId?: string;
    query?: string;
    includeOtherLists?: boolean;
    onList?: readonly string[];
    inBasket?: readonly string[];
    checkedOnList?: readonly string[];
    stickyRunningLowOrder?: readonly string[];
    waitingAtOpen?: ReadonlySet<string>;
    aisles?: Aisles;
  },
): BuyAgainCatalog {
  const merged = mergeVariants(history);
  const waiting = new Set(onList.map(itemKey));
  const basket = new Set((inBasket ?? onList).map(itemKey));
  const checked = new Set(checkedOnList.map(itemKey));
  const foldedQuery = fold(query);
  const searching = foldedQuery !== "";
  const stickyRank = stickyRunningLowOrder
    ? new Map(stickyRunningLowOrder.map((key, index) => [key, index]))
    : null;

  const belongsToOtherList = (item: MergedBoughtItem) =>
    Boolean(listId && item.listIds.length > 0 && !item.listIds.includes(listId));

  const hasOtherLists = merged.some(belongsToOtherList);

  const enriched = merged.map((item) => {
    const key = itemKey(item.name);
    const isOnList = waiting.has(key);
    const isChecked = checked.has(key);
    const otherList = belongsToOtherList(item);
    const lateness = isChecked ? 0 : howLate(item, now);
    const pairMatches =
      isChecked || isOnList
        ? 0
        : item.pairedWith.filter((other) => basket.has(itemKey(other))).length;
    const isRunningLow = stickyRank
      ? stickyRank.has(key) && !otherList
      : !isChecked && !otherList && lateOrPaired(lateness, pairMatches);
    const onThisList = Boolean(listId && item.listIds.includes(listId));
    const fit = searching ? catalogMatch(fold(item.name), foldedQuery) : null;
    const rankScore =
      idleScore(item.trips, lateness) * (onThisList ? LIST_BOOST : 1) + pairMatches * PAIR_BOOST;

    return {
      key,
      entry: {
        name: item.name,
        quantity: item.quantity,
        variants: item.variants,
        trips: item.trips,
        lastBoughtAt: item.lastBoughtAt,
        usualDays: usualGapDays(item),
        runningLow: isRunningLow,
        paired: pairMatches > 0 && (lateness === null || lateness >= JUST_BOUGHT),
        onList: isOnList,
        checked: isChecked,
        forThisList: !otherList,
        match: fit,
      } satisfies BuyAgainCatalogItem,
      score: rankScore,
      fit,
    };
  });

  const visible = enriched.filter(({ entry, fit }) => {
    if (searching) return fit !== null;
    return includeOtherLists || entry.forThisList;
  });

  const runningLowItems = searching
    ? []
    : visible
        .filter(({ entry }) => entry.runningLow)
        .toSorted((a, b) => {
          if (stickyRank) {
            return (stickyRank.get(a.key) ?? Infinity) - (stickyRank.get(b.key) ?? Infinity);
          }
          return byScore(a.score, b.score, a.entry.name, b.entry.name);
        })
        .map(({ entry }) => entry);

  const runningLowKeys = new Set(runningLowItems.map((entry) => itemKey(entry.name)));
  const remaining = visible.filter(({ key }) => !runningLowKeys.has(key));

  const last = ({ key }: { key: string }) => waitingAtOpen?.has(key) ?? false;
  const sections = (
    aisles.sorted
      ? inAisles(remaining, (candidate) => candidate.entry.name, aisles)
      : [{ category: null, items: remaining }].filter(({ items }) => items.length > 0)
  ).map(({ category, items: bucket }) => {
    bucket.sort((a, b) => {
      if (searching && a.fit !== b.fit) return (a.fit ?? 2) - (b.fit ?? 2);
      if (!searching && last(a) !== last(b)) return last(a) ? 1 : -1;
      if (a.entry.forThisList !== b.entry.forThisList) return a.entry.forThisList ? -1 : 1;
      return (
        b.entry.trips - a.entry.trips ||
        Temporal.Instant.compare(
          Temporal.Instant.from(b.entry.lastBoughtAt),
          Temporal.Instant.from(a.entry.lastBoughtAt),
        ) ||
        a.entry.name.localeCompare(b.entry.name)
      );
    });
    return { category, items: bucket.map(({ entry }) => entry), nothingToAdd: bucket.every(last) };
  });
  if (searching) {
    const bestFit = (items: BuyAgainCatalogItem[]) => Math.min(...items.map((i) => i.match ?? 2));
    sections.sort((a, b) => bestFit(a.items) - bestFit(b.items));
  } else {
    sections.sort((a, b) => Number(a.nothingToAdd) - Number(b.nothingToAdd));
  }

  return {
    runningLow: runningLowItems,
    sections: sections.map(({ category, items }) => ({ category, items })),
    hasOtherLists,
    total: runningLowItems.length + remaining.length,
  };
}

export function runningLowToAdd(catalog: BuyAgainCatalog): BuyAgainCatalogItem[] {
  return catalog.runningLow.filter((item) => !item.onList && !item.checked);
}

export type BuyAgainFor = {
  loaded: boolean;
  offer: (typed: string, pinned?: ReadonlySet<string>) => BuyAgainSuggestion[];
  browse: (options?: {
    query?: string;
    includeOtherLists?: boolean;
    stickyRunningLowOrder?: readonly string[];
    waitingAtOpen?: ReadonlySet<string>;
  }) => BuyAgainCatalog;
  runningLowToAdd: () => BuyAgainCatalogItem[];
};

export function buyAgainFor(
  history: BoughtItem[],
  list: ShoppingList | undefined,
  listId: string | undefined,
  now: Temporal.Instant,
  aisles: Aisles = USUAL_AISLES,
): BuyAgainFor {
  const waiting = list?.items.filter((item) => !item.checked) ?? [];
  const waitingNames = waiting.map((item) => item.name);
  const tickedNames = list?.items.filter((item) => item.checked).map((item) => item.name) ?? [];
  const browse: BuyAgainFor["browse"] = (options = {}) =>
    browseBuyAgain(history, {
      now,
      listId,
      ...options,
      onList: waitingNames,
      inBasket: waitingNames,
      checkedOnList: tickedNames,
      aisles,
    });

  return {
    loaded: list !== undefined && history.length > 0,
    offer: (typed, pinned) => {
      const isTyping = typed.trim() !== "";
      const onList = waiting
        .filter((item) => isTyping || !pinned?.has(item.id))
        .map((item) => item.name);
      return suggestBuyAgain(history, {
        now,
        typed,
        listId,
        onList,
        inBasket: waitingNames,
        checkedOnList: tickedNames,
      });
    },
    browse,
    runningLowToAdd: () => runningLowToAdd(browse()),
  };
}

const SUBSTRING_MIN = 3;

function catalogMatch(name: string, query: string): 0 | 1 | 2 | null {
  if (name.startsWith(query)) return 0;
  if (name.split(/[\s-]+/).some((word) => word.startsWith(query))) return 1;
  return query.length >= SUBSTRING_MIN && name.includes(query) ? 2 : null;
}

export type FilterEnterTarget =
  | { kind: "item"; item: BuyAgainCatalogItem }
  | { kind: "add" }
  | { kind: "ambiguous"; count: number };

export function filterEnterTarget(
  items: readonly BuyAgainCatalogItem[],
  typedName: string,
): FilterEnterTarget {
  const key = itemKey(typedName);
  const exact = items.find((item) => itemKey(item.name) === key);
  if (exact) return { kind: "item", item: exact };
  const typed = fold(typedName);
  const abbreviated = items.filter((item) => abbreviates(fold(item.name), typed));
  if (abbreviated.length === 1 && abbreviated[0]) return { kind: "item", item: abbreviated[0] };
  if (abbreviated.length > 1) return { kind: "ambiguous", count: abbreviated.length };
  return { kind: "add" };
}

function abbreviates(name: string, typed: string): boolean {
  if (typed === "") return false;
  for (let at = name.indexOf(typed); at !== -1; at = name.indexOf(typed, at + 1)) {
    const startsWord = at === 0 || /[\s-]/.test(name[at - 1] ?? "");
    const next = name[at + typed.length];
    if (startsWord && next !== undefined && !/[\s-]/.test(next)) return true;
  }
  return false;
}

function usualGapDays({ trips, firstBoughtAt, lastBoughtAt }: BoughtItem): number | null {
  if (trips < 2) return null;
  const spanHours = Temporal.Instant.from(firstBoughtAt)
    .until(Temporal.Instant.from(lastBoughtAt))
    .total("hours");
  return Math.max(1, Math.round(spanHours / (trips - 1) / DAY_HOURS));
}

function byScore(aScore: number, bScore: number, aName: string, bName: string) {
  return bScore - aScore || aName.localeCompare(bName);
}
