// Co-purchase pairs ("often bought together"): finds items frequently bought on the same shopping
// day using lift and conditional confidence, so ubiquitous staples don't pair with everything.

/** Minimum shared shopping days before two items count as a pair */
const MIN_SHARED_TRIPS = 2;

/** Minimum total household shopping days needed before lift is meaningful */
const MIN_TOTAL_TRIPS = 3;

/** Pair must occur at least this much more often than chance */
const MIN_LIFT = 1.5;

/** Buying the trigger item must co-occur with the target on at least this share of its trips */
const MIN_CONFIDENCE = 0.35;

/** Maximum trigger names stored per item */
const MAX_PAIRS_PER_ITEM = 5;

export type PurchaseTripDay = {
  /** Lowercased item name */
  item: string;
  /** Calendar date string ("YYYY-MM-DD") */
  day: string;
};

/**
 * Given distinct (item, day) pairs and a map from lowercased name to display name, returns a map
 * from lowercased item name to the display names of items that strongly trigger it (i.e. when one
 * of those trigger items is on the list, this item is often bought on the same trip).
 */
export function buildPurchasePairs(
  tripDays: readonly PurchaseTripDay[],
  displayNames: ReadonlyMap<string, string>,
): Map<string, string[]> {
  const { byDay, tripsByItem } = groupByDay(tripDays, displayNames);
  const totalTrips = byDay.size;
  if (totalTrips < MIN_TOTAL_TRIPS) return new Map();

  // For each target item, collect triggers that strongly predict it
  const triggersByTarget = new Map<string, { name: string; strength: number }[]>();
  const addTrigger = (target: string, trigger: string, strength: number) => {
    const triggerName = displayNames.get(trigger);
    if (!triggerName) return;
    let list = triggersByTarget.get(target);
    if (!list) {
      list = [];
      triggersByTarget.set(target, list);
    }
    list.push({ name: triggerName, strength });
  };

  for (const { a, b, both } of countSharedDays([...byDay.values()], [...tripsByItem.keys()])) {
    if (both < MIN_SHARED_TRIPS) continue;
    const tripsA = tripsByItem.get(a) ?? 0;
    const tripsB = tripsByItem.get(b) ?? 0;
    if (tripsA === 0 || tripsB === 0) continue;

    const lift = (both * totalTrips) / (tripsA * tripsB);
    if (lift < MIN_LIFT) continue;

    const confAToB = both / tripsA;
    if (confAToB >= MIN_CONFIDENCE) addTrigger(b, a, lift * confAToB);

    const confBToA = both / tripsB;
    if (confBToA >= MIN_CONFIDENCE) addTrigger(a, b, lift * confBToA);
  }

  const result = new Map<string, string[]>();
  for (const [target, triggers] of triggersByTarget) {
    triggers.sort((x, y) => y.strength - x.strength || x.name.localeCompare(y.name));
    result.set(
      target,
      triggers.slice(0, MAX_PAIRS_PER_ITEM).map((entry) => entry.name),
    );
  }
  return result;
}

/** The distinct items bought each day, and on how many days each item was bought */
function groupByDay(
  tripDays: readonly PurchaseTripDay[],
  displayNames: ReadonlyMap<string, string>,
) {
  const byDay = new Map<string, Set<string>>();
  const tripsByItem = new Map<string, number>();
  for (const { item, day } of tripDays) {
    if (!displayNames.has(item)) continue;
    let items = byDay.get(day);
    if (!items) {
      items = new Set();
      byDay.set(day, items);
    }
    if (!items.has(item)) {
      items.add(item);
      tripsByItem.set(item, (tripsByItem.get(item) ?? 0) + 1);
    }
  }
  return { byDay, tripsByItem };
}

/**
 * Each pair of `names` bought on the same day, and on how many days. Counted in one table of numbers
 * rather than under a text key per pair: a household that buys 300 things every day of the year
 * makes 16 million pairs, and the API answers nobody else while it counts.
 */
function* countSharedDays(
  days: readonly ReadonlySet<string>[],
  names: readonly string[],
): Generator<{ a: string; b: string; both: number }> {
  const indexes = new Map(names.map((name, index) => [name, index]));
  const size = names.length;
  // Row a, column b, with a before b. A year has too few days to overflow 16 bits
  const counts = new Uint16Array(size * size);
  for (const items of days) {
    const bought = Uint16Array.from(items, (item) => indexes.get(item) ?? 0).toSorted();
    for (let i = 0; i < bought.length; i++) {
      const row = (bought[i] ?? 0) * size;
      for (let j = i + 1; j < bought.length; j++) {
        const cell = row + (bought[j] ?? 0);
        counts[cell] = (counts[cell] ?? 0) + 1;
      }
    }
  }
  for (const [i, a] of names.entries()) {
    for (const [j, b] of names.entries()) {
      const both = counts[i * size + j] ?? 0;
      if (both > 0) yield { a, b, both };
    }
  }
}
