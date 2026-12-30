const MIN_SHARED_TRIPS = 2;

const MIN_TOTAL_TRIPS = 3;

const MIN_LIFT = 1.5;

const MIN_CONFIDENCE = 0.35;

const MAX_PAIRS_PER_ITEM = 5;

export type PurchaseTripDay = {
  item: string;
  day: string;
};

export function buildPurchasePairs(
  tripDays: readonly PurchaseTripDay[],
  displayNames: ReadonlyMap<string, string>,
): Map<string, string[]> {
  const { byDay, tripsByItem } = groupByDay(tripDays, displayNames);
  const totalTrips = byDay.size;
  if (totalTrips < MIN_TOTAL_TRIPS) return new Map();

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

function* countSharedDays(
  days: readonly ReadonlySet<string>[],
  names: readonly string[],
): Generator<{ a: string; b: string; both: number }> {
  const indexes = new Map(names.map((name, index) => [name, index]));
  const size = names.length;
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
