// What a demo household starts with: four lists, two months of shopping trips, chores that have
// been kept up (mostly), private to-dos, House info, and six weeks of lunches. Everything is dated from `today`, so the demo never
// looks stale. Plain records only; demo.repo.ts inserts them.
import { nextFixedDay, type FixedRule, type RepeatRule } from "../chores/chore-schedule.ts";
import type { EntryContent } from "../house-info/house-info.schema.ts";
import { mealKey } from "../meals/meal-name.ts";

/** The visitor and the two made-up housemates the demo household is shared with */
export type DemoPeople = { you: string; noor: string; sam: string };

export type DemoSeed = {
  lists: { id: string; name: string; createdAt: Temporal.Instant }[];
  items: {
    listId: string;
    name: string;
    quantity: string | null;
    addedById: string;
    checkedById: string | null;
    checkedAt: Temporal.Instant | null;
    createdAt: Temporal.Instant;
  }[];
  purchases: {
    listId: string;
    name: string;
    quantity: string | null;
    boughtAt: Temporal.Instant;
  }[];
  trip: { listId: string; shopperId: string; startedAt: Temporal.Instant };
  chores: {
    id: string;
    name: string;
    repeat: RepeatRule | null;
    dueOn: Temporal.PlainDate | null;
    assigneeId: string | null;
    history: DemoCompletion[];
  }[];
  todos: {
    name: string;
    notes: string | null;
    /** Missing for one that's done once */
    repeat?: RepeatRule;
    lastDoneOn?: Temporal.PlainDate;
    dueOn: Temporal.PlainDate | null;
    doneAt: Temporal.Instant | null;
  }[];
  houseInfo: (EntryContent & { updatedBy: string })[];
  meals: {
    id: string;
    name: string;
    nameKey: string;
    ingredients: string[];
    note: string | null;
  }[];
  plannedMeals: { mealId: string; day: Temporal.PlainDate; cookId: string | null }[];
};

type DemoCompletion = {
  completedById: string;
  completedOn: Temporal.PlainDate;
  skipped: boolean;
  /** When it was marked, which the history is sorted by and shows */
  createdAt: Temporal.Instant;
  /** What it was due before, so Undo puts it back. Null for a chore without a date. */
  previousDueOn: Temporal.PlainDate | null;
};

type ListKey = "groceries" | "bbq" | "hardware" | "drugstore";

/** What the household buys again and again, how often (every so many days), and where */
const USUALS: { name: string; quantity: string | null; everyDays: number; list: ListKey }[] = [
  { name: "Oat milk", quantity: "2", everyDays: 4, list: "groceries" },
  { name: "Bananas", quantity: null, everyDays: 4, list: "groceries" },
  { name: "Sourdough", quantity: null, everyDays: 5, list: "groceries" },
  { name: "Spinach", quantity: null, everyDays: 7, list: "groceries" },
  { name: "Greek yoghurt", quantity: null, everyDays: 7, list: "groceries" },
  { name: "Eggs", quantity: "12", everyDays: 8, list: "groceries" },
  { name: "Cherry tomatoes", quantity: null, everyDays: 7, list: "groceries" },
  { name: "Avocados", quantity: "3", everyDays: 8, list: "groceries" },
  { name: "Hummus", quantity: null, everyDays: 9, list: "groceries" },
  { name: "Pasta", quantity: "2", everyDays: 10, list: "groceries" },
  { name: "Coffee", quantity: null, everyDays: 12, list: "groceries" },
  { name: "Cheddar", quantity: null, everyDays: 12, list: "groceries" },
  { name: "Sparkling water", quantity: "6", everyDays: 9, list: "groceries" },
  { name: "Dark chocolate", quantity: null, everyDays: 10, list: "groceries" },
  { name: "Frozen peas", quantity: null, everyDays: 16, list: "groceries" },
  { name: "Toilet paper", quantity: null, everyDays: 18, list: "groceries" },
  { name: "Kitchen roll", quantity: null, everyDays: 20, list: "groceries" },
  { name: "Olive oil", quantity: null, everyDays: 25, list: "groceries" },
  { name: "Laundry detergent", quantity: null, everyDays: 28, list: "groceries" },
  { name: "Toothpaste", quantity: null, everyDays: 24, list: "drugstore" },
  { name: "Shampoo", quantity: null, everyDays: 30, list: "drugstore" },
  { name: "Burger buns", quantity: "8", everyDays: 14, list: "bbq" },
  { name: "Sausages", quantity: "12", everyDays: 14, list: "bbq" },
  { name: "Beer", quantity: "12", everyDays: 14, list: "bbq" },
];

const HISTORY_DAYS = 56;
// Someone shops every few days; each trip buys whatever has run out by then
const TRIP_EVERY_DAYS = [3, 4, 3, 4, 5];

export function buildDemoSeed(
  people: DemoPeople,
  now: Temporal.Instant,
  today: Temporal.PlainDate,
): DemoSeed {
  return { ...buildRest(people, now, today), ...demoMeals(people, today) };
}

function buildRest(
  people: DemoPeople,
  now: Temporal.Instant,
  today: Temporal.PlainDate,
): Omit<DemoSeed, "meals" | "plannedMeals"> {
  const listIds: Record<ListKey, string> = {
    groceries: crypto.randomUUID(),
    bbq: crypto.randomUUID(),
    hardware: crypto.randomUUID(),
    drugstore: crypto.randomUUID(),
  };
  const hoursAgo = (hours: number) => now.subtract({ hours });
  const minutesAgo = (minutes: number) => now.subtract({ minutes });
  const daysAgo = (days: number) => today.subtract({ days });
  const { you, noor, sam } = people;

  const item = (
    list: ListKey,
    name: string,
    quantity: string | null,
    addedById: string,
    addedHoursAgo: number,
    checkedById: string | null = null,
  ) => ({
    listId: listIds[list],
    name,
    quantity,
    addedById,
    checkedById,
    checkedAt: checkedById ? minutesAgo(5) : null,
    createdAt: hoursAgo(addedHoursAgo),
  });

  return {
    // Lists show oldest first, so the everyday one leads
    lists: [
      { id: listIds.groceries, name: "Groceries", createdAt: hoursAgo(HISTORY_DAYS * 24 + 4) },
      { id: listIds.drugstore, name: "Drugstore", createdAt: hoursAgo(HISTORY_DAYS * 24 + 3) },
      { id: listIds.hardware, name: "Hardware store", createdAt: hoursAgo(60) },
      { id: listIds.bbq, name: "Saturday BBQ", createdAt: hoursAgo(31) },
    ],
    items: [
      // The oldest unticked item is the one a housemate's turn ticks first
      item("groceries", "Oat milk", "2", you, 22),
      item("groceries", "Bananas", null, sam, 20),
      item("groceries", "Cherry tomatoes", null, sam, 18),
      item("groceries", "Sourdough", null, noor, 9, noor),
      item("groceries", "Avocados", "3", noor, 8),
      item("groceries", "Spinach", null, you, 7),
      item("groceries", "Lemons", "2", noor, 7),
      item("groceries", "Eggs", "12", sam, 6, noor),
      item("groceries", "Greek yoghurt", null, you, 6, noor),
      item("groceries", "Hummus", null, noor, 5),
      item("groceries", "Cheddar", null, sam, 4),
      item("groceries", "Pasta", "2", you, 4),
      item("groceries", "Frozen peas", null, sam, 3),
      item("groceries", "Coffee", null, noor, 3),
      item("groceries", "Dark chocolate", null, sam, 2),
      item("groceries", "Sparkling water", "6", you, 2),
      item("groceries", "Toilet paper", null, you, 1),
      item("bbq", "Sausages", "12", sam, 30),
      item("bbq", "Burger buns", "8", sam, 30),
      item("bbq", "Beer", "12", sam, 29),
      item("bbq", "Cucumber", null, noor, 26),
      item("bbq", "Feta", null, noor, 26),
      item("bbq", "Limes", "4", you, 25),
      item("bbq", "Crisps", null, you, 25),
      item("bbq", "Ice cream", null, noor, 24),
      item("hardware", "Light bulbs", "4", sam, 50),
      item("hardware", "Picture hooks", null, you, 48),
      item("hardware", "Bin bags", null, noor, 40),
      item("drugstore", "Sunscreen", null, noor, 34),
      item("drugstore", "Plasters", null, you, 33),
      item("drugstore", "Deodorant", null, sam, 12),
    ],
    purchases: purchaseHistory(listIds, hoursAgo),
    trip: { listId: listIds.groceries, shopperId: noor, startedAt: minutesAgo(12) },
    chores: [
      binsEveryOtherSunday(),
      weekly("Take the recycling out", noor, 1, 1),
      weekly("Hoover the living room", you, 1, 4),
      weekly("Change the bed sheets", you, 2, 0),
      weekly("Wipe down the fridge", sam, 4, 12),
      {
        id: crypto.randomUUID(),
        name: "Water the plants",
        repeat: { every: 3, unit: "day" },
        dueOn: daysAgo(1),
        assigneeId: null,
        // Last done four days ago, so it's a day overdue
        history: [4, 7, 10, 13, 16, 19, 22].map((days, i) =>
          completion([noor, you, sam][i % 3] ?? you, daysAgo(days)),
        ),
      },
      {
        id: crypto.randomUUID(),
        name: "Clean the bathroom",
        repeat: { every: 2, unit: "week" },
        dueOn: today.add({ days: 3 }),
        assigneeId: noor,
        history: [
          // A day late, so it's next due two weeks after that
          completion(noor, daysAgo(11), { dueOn: daysAgo(12) }),
          completion(noor, daysAgo(26), { skipped: true }),
          completion(noor, daysAgo(40)),
          completion(sam, daysAgo(54)),
        ],
      },
      oneOff("Defrost the freezer", you, today.add({ days: 10 })),
      oneOff("Pay the energy bill", noor, today.add({ days: 5 })),
      {
        ...oneOff("Descale the kettle", sam, null),
        history: [completion(sam, daysAgo(2), { dueOn: null })],
      },
    ],
    todos: [
      { name: "Book the dentist", notes: null, dueOn: today, doneAt: null },
      { name: "Return the library books", notes: null, dueOn: daysAgo(2), doneAt: null },
      {
        name: "Renew bike insurance",
        notes: "Compare quotes first",
        dueOn: today.add({ days: 6 }),
        doneAt: null,
      },
      rentSplitOnFirstMondays(),
      { name: "Plan Sam's birthday dinner", notes: "He likes Thai", dueOn: null, doneAt: null },
      { name: "Cancel the gym trial", notes: null, dueOn: null, doneAt: hoursAgo(26) },
    ],
    // Made up, every one of them
    houseInfo: [
      {
        kind: "wifi",
        fields: { network: "Fernhill-5G", password: "kettle-on-42", security: "WPA" },
        sensitive: true,
        updatedBy: noor,
      },
      {
        kind: "code",
        fields: { label: "Front door", code: "4471" },
        sensitive: true,
        updatedBy: sam,
      },
      {
        kind: "contact",
        fields: { name: "Pat Example", role: "Landlord", phone: "+44 20 7946 0000" },
        sensitive: false,
        updatedBy: noor,
      },
      {
        kind: "note",
        fields: {
          title: "Topping up the boiler",
          text: "Open the grey tap under the boiler until the dial reads 1.5, then close it again.",
        },
        sensitive: false,
        updatedBy: sam,
      },
    ],
  };

  /** Private, and on the first Monday of every month: the next one, today included */
  function rentSplitOnFirstMondays(): DemoSeed["todos"][number] {
    const firstMonday = { kind: "fixed", unit: "month", every: 1, week: 1, weekday: 1 } as const;
    const from = (after: Temporal.PlainDate) => {
      const rule: FixedRule = { ...firstMonday, anchor: after };
      return nextFixedDay(rule, after);
    };
    const dueOn = from(daysAgo(1));
    return {
      name: "Send Noor the rent split",
      notes: null,
      repeat: { ...firstMonday, anchor: dueOn },
      dueOn,
      doneAt: null,
      // The first Monday of the month before
      lastDoneOn: from(dueOn.subtract({ months: 1 }).with({ day: 1 }).subtract({ days: 1 })),
    };
  }

  /**
   * A fixed chore: the bins go out every other Sunday, the next one from today on, and were put
   * out on the Sundays before it, once by someone else
   */
  function binsEveryOtherSunday(): DemoSeed["chores"][number] {
    // Sunday is ISO weekday 7: the next Sunday, or today when it's Sunday
    const dueOn = today.add({ days: (7 - today.dayOfWeek) % 7 });
    return {
      id: crypto.randomUUID(),
      name: "Take out the bins",
      repeat: { kind: "fixed", unit: "week", every: 2, days: [7], anchor: dueOn },
      dueOn,
      assigneeId: sam,
      history: [1, 2, 3, 4]
        .map((n) => completion(n === 2 ? noor : sam, dueOn.subtract({ weeks: 2 * n })))
        .filter(
          (entry) => Temporal.PlainDate.compare(entry.completedOn, daysAgo(HISTORY_DAYS)) > 0,
        ),
    };
  }

  /**
   * A chore repeating every `every` weeks, done on time by its assignee (once by someone else),
   * due `dueInDays` from today
   */
  function weekly(
    name: string,
    assigneeId: string,
    every: number,
    dueInDays: number,
  ): DemoSeed["chores"][number] {
    const period = 7 * every;
    const lastDone = period - dueInDays;
    const helper = [you, noor, sam].find((id) => id !== assigneeId) ?? you;
    return {
      id: crypto.randomUUID(),
      name,
      repeat: { every, unit: "week" },
      dueOn: today.add({ days: dueInDays }),
      assigneeId,
      history: [0, 1, 2, 3, 4]
        .map((n) => completion(n === 2 ? helper : assigneeId, daysAgo(lastDone + n * period)))
        .filter(
          (entry) => Temporal.PlainDate.compare(entry.completedOn, daysAgo(HISTORY_DAYS)) > 0,
        ),
    };
  }
}

/**
 * An entry in a chore's history: done on `on`, the day it was due unless `dueOn` says otherwise, at
 * a time of day that differs from one day to the next
 */
function completion(
  completedById: string,
  on: Temporal.PlainDate,
  { dueOn = on, skipped = false }: { dueOn?: Temporal.PlainDate | null; skipped?: boolean } = {},
): DemoCompletion {
  const plainTime = Temporal.PlainTime.from({ hour: 9 + (on.day % 11), minute: (on.day * 7) % 60 });
  return {
    completedById,
    completedOn: on,
    skipped,
    createdAt: on.toZonedDateTime({ timeZone: "UTC", plainTime }).toInstant(),
    previousDueOn: dueOn,
  };
}

/** A chore done once, or not yet */
function oneOff(
  name: string,
  assigneeId: string,
  dueOn: Temporal.PlainDate | null,
): DemoSeed["chores"][number] {
  return { id: crypto.randomUUID(), name, repeat: null, dueOn, assigneeId, history: [] };
}

/**
 * Two months of shopping trips: every few days someone shops, and each trip buys the usuals that
 * have run out by then, so items bought together show up as bought together
 */
function purchaseHistory(
  listIds: Record<ListKey, string>,
  hoursAgo: (hours: number) => Temporal.Instant,
): DemoSeed["purchases"] {
  const lastBought = new Map<string, number>();
  const purchases: DemoSeed["purchases"] = [];
  let day = HISTORY_DAYS;
  for (let trip = 0; day > 0; trip++) {
    for (const [index, usual] of USUALS.entries()) {
      const last = lastBought.get(usual.name);
      // Staggered at the start, so not everything is bought on the first trip
      const due = last === undefined ? index % 3 === trip % 3 : last - day >= usual.everyDays;
      if (!due) continue;
      lastBought.set(usual.name, day);
      purchases.push({
        listId: listIds[usual.list],
        name: usual.name,
        quantity: usual.quantity,
        // Around midday, a minute or so apart, as items are ticked off along the aisles
        boughtAt: hoursAgo(day * 24 - 12).add({ minutes: index }),
      });
    }
    day -= TRIP_EVERY_DAYS[trip % TRIP_EVERY_DAYS.length] ?? 4;
  }
  return purchases;
}

/** What the household has for lunch, made up */
const MEALS: { key: string; name: string; ingredients: string[]; note: string | null }[] = [
  {
    key: "lasagne",
    name: "Lasagne",
    ingredients: ["Lasagne sheets", "500 g minced beef", "2 onions", "Passata", "Mozzarella"],
    note: null,
  },
  {
    key: "curry",
    name: "Green curry",
    ingredients: ["Green curry paste", "Coconut milk", "Chicken thighs", "Jasmine rice", "Lime"],
    note: null,
  },
  {
    key: "soup",
    name: "Pumpkin soup",
    ingredients: ["Pumpkin", "Onion", "Ginger", "Stock cubes", "Crusty bread"],
    note: "Noor's recipe: roast the pumpkin first",
  },
  {
    key: "tacos",
    name: "Tacos",
    ingredients: ["Tortillas", "Black beans", "2 avocados", "Lime", "Coriander"],
    note: null,
  },
  { key: "pesto", name: "Pasta pesto", ingredients: ["Pasta", "Pesto", "Parmesan"], note: null },
  {
    key: "shakshuka",
    name: "Shakshuka",
    ingredients: ["6 eggs", "Tinned tomatoes", "Feta", "Peppers"],
    note: null,
  },
  { key: "risotto", name: "Mushroom risotto", ingredients: [], note: null },
  {
    key: "chilli",
    name: "Chilli con carne",
    ingredients: ["500 g minced beef", "Kidney beans", "Tinned tomatoes", "Rice"],
    note: null,
  },
  {
    key: "fishpie",
    name: "Fish pie",
    ingredients: ["Fish pie mix", "Potatoes", "Frozen peas", "Milk"],
    note: null,
  },
  {
    key: "wraps",
    name: "Halloumi wraps",
    ingredients: ["Halloumi", "Wraps", "Hummus", "Rocket"],
    note: null,
  },
];

/**
 * Five weeks of lunches before this one, so Cook again offers six meals whatever the day (what was
 * cooked in the last two weeks or is planned this week rests), and this week partly planned, some
 * with a cook, all with ingredients to send to a list
 */
function demoMeals(
  { you, noor, sam }: DemoPeople,
  today: Temporal.PlainDate,
): Pick<DemoSeed, "meals" | "plannedMeals"> {
  const ids = new Map(MEALS.map((meal) => [meal.key, crypto.randomUUID()]));
  const id = (key: string) => {
    const found = ids.get(key);
    if (!found) throw new Error(`No demo meal "${key}"`);
    return found;
  };
  const monday = today.subtract({ days: today.dayOfWeek - 1 });
  // Days counted from this week's Monday: negative is earlier
  const on = (day: number, key: string, cookId: string | null = null) => ({
    mealId: id(key),
    day: monday.add({ days: day }),
    cookId,
  });
  return {
    meals: MEALS.map(({ key, ...meal }) => ({ id: id(key), nameKey: mealKey(meal.name), ...meal })),
    plannedMeals: [
      // More than two weeks before this week's Monday: offered by Cook again on any day
      on(-35, "lasagne", noor),
      on(-34, "chilli", sam),
      on(-32, "fishpie", you),
      on(-31, "tacos", sam),
      on(-28, "shakshuka", you),
      on(-27, "soup", noor),
      on(-25, "wraps", you),
      on(-24, "risotto", sam),
      on(-21, "tacos", sam),
      on(-20, "chilli"),
      on(-18, "shakshuka", you),
      on(-17, "fishpie", noor),
      on(-15, "wraps"),
      // The last two weeks: only meals planned again this week, which rest anyway
      on(-13, "pesto", you),
      on(-11, "curry", noor),
      on(-10, "lasagne"),
      on(-7, "pesto"),
      on(-6, "soup", noor),
      on(-4, "curry", sam),
      // This week
      on(0, "pesto", you),
      on(1, "curry", noor),
      on(3, "lasagne", sam),
      on(5, "soup"),
    ],
  };
}
