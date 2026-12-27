// Send to list, for a lunch and for a whole week: which list a tap goes to, which lists it offers
// instead, what the foot and the week's row say, which lines a review sends, and remembering the
// list this device sent to last, so it's offered first next time. The lists and the sending are
// shopping's, handed in by the meals route (`SendLists`), since features don't import each other.
import { readStorage, writeStorage } from "@/lib/device-storage.ts";

import type { Meal } from "./meals.api.ts";

export type ListChoice = { id: string; name: string };

/** A list that has everything already, and what to say of amounts on it that fall short */
export type AlreadyOn = {
  list: ListChoice;
  short: string[];
  /** How much of it is ticked off there */
  inCart: "none" | "some" | "all";
};

/** The household's shopping lists, and putting lines on one of them (shopping's quick add rules) */
export type SendLists = {
  lists: readonly ListChoice[];
  /** The first list holding all of `lines` (shopping's listHolding, last-sent first), or null */
  holding: (lines: readonly string[]) => AlreadyOn | null;
  send: (list: ListChoice, lines: readonly string[]) => void;
};

/** A lunch going on a shopping list */
export type ShopMeal = Pick<Meal, "name" | "ingredients">;

/** One thing some lines ask for, held against a list (shopping's `neededItems`) */
export type NeededLine = {
  key: string;
  name: string;
  /** All of it that's needed, or null when no line gives an amount */
  needed: string | null;
  /** The lines that ask for it, as written */
  lines: readonly string[];
  /** The item on the list that's the same thing, waiting or ticked */
  onList: { name: string; checked: boolean; quantity: string | null } | null | undefined;
  mismatch: { listed: string | null; needed: string } | null;
};

/** The list this device last sent to: on the device only, like the other choices a phone keeps */
type ListMemory = { last: () => string | null; remember: (listId: string) => void };

const KEY = "taskhold:meals-list";

const onDevice: ListMemory = {
  last: () => readStorage(KEY),
  remember: (listId) => void writeStorage(KEY, listId),
};

/** The lists with the one last sent to first, the rest as they were */
export function lastSentFirst<List extends { id: string }>(
  lists: readonly List[],
  memory: ListMemory = onDevice,
): List[] {
  const last = memory.last();
  return lists.toSorted((a, b) => Number(b.id === last) - Number(a.id === last));
}

/**
 * The list a tap sends to without asking: the only one, or the one this device last sent to while
 * it's still there. Null when it has to be picked.
 */
function sendTarget(lists: readonly ListChoice[], memory: ListMemory): ListChoice | null {
  const [only, ...others] = lists;
  if (only && others.length === 0) return only;
  const last = memory.last();
  return lists.find((list) => list.id === last) ?? null;
}

/** "Everything's on Groceries", or in the cart once it's ticked off there */
export function alreadyText({ list, inCart }: AlreadyOn): string {
  if (inCart === "all") return "Everything's in the cart";
  return `Everything's on ${list.name}${inCart === "some" ? " or in the cart" : ""}`;
}

export type LunchSend = {
  /** The list that has all of it already, if one does */
  already: AlreadyOn | null;
  /** Where one tap sends it, or null when it has to be picked */
  target: ListChoice | null;
  /** The lists to pick from, the last sent to first */
  choices: ListChoice[];
  /** Puts the ingredients on `list`, and remembers it for next time */
  send: (list: ListChoice) => void;
};

/** Sending one lunch's ingredients, from its sheet's foot */
export function lunchSend(
  sendLists: SendLists,
  ingredients: readonly string[],
  memory: ListMemory = onDevice,
): LunchSend {
  const already = sendLists.holding(ingredients);
  return {
    already,
    target: sendTarget(sendLists.lists, memory),
    choices: lastSentFirst(sendLists.lists, memory).filter(
      // What's in the cart can go back on the same list, to buy it again
      ({ id }) => id !== already?.list.id || already.inCart !== "none",
    ),
    send: (list) => {
      memory.remember(list.id);
      sendLists.send(list, ingredients);
    },
  };
}

/** One thing the week's lunches ask for, as the review shows it (`ShopWeekSheet`'s `ShopItem`) */
type ReviewRow = {
  key: string;
  name: string;
  amount: string | null;
  meals: string;
  there: boolean;
  tickedOff: { amount: string | null } | null;
  mismatch: { listed: string | null; needed: string } | null;
};

export type WeekSend = {
  /** "Shop for this week" */
  title: string;
  /** What the row under the week says */
  row: { tone: "plain" | "accent"; sub: string };
  /** The list the review adds to, or undefined when there's none */
  list: ListChoice | undefined;
  /** The list to keep while the review is open, whatever a housemate ticks off meanwhile */
  pickOnOpen: () => string | null;
  /** The review's rows, given what the lunches need held against `list` */
  rows: (needed: readonly NeededLine[]) => ReviewRow[];
  /** Puts the lines of the things `keys` names on `list`, and remembers it for next time */
  send: (keys: ReadonlySet<string>, needed: readonly NeededLine[]) => void;
};

/** Shopping for a week's lunches in one go, through the review */
export function weekSend(
  sendLists: SendLists,
  {
    lunches,
    weekName,
    picked,
  }: {
    lunches: readonly ShopMeal[];
    weekName: string;
    /** The list kept for the open review, if any */
    picked: string | null;
  },
  memory: ListMemory = onDevice,
): WeekSend {
  const { lists } = sendLists;
  const lines = lunches.flatMap((lunch) => lunch.ingredients);
  const already = sendLists.holding(lines);
  const unpicked = () => already?.list ?? sendTarget(lists, memory) ?? lists[0];
  const list = lists.find(({ id }) => id === picked) ?? unpicked();
  return {
    title: `Shop for ${weekName}`,
    row: {
      tone: already ? "plain" : "accent",
      sub: already ? alreadySub(already) : lunchCount(lunches.length),
    },
    list,
    pickOnOpen: () => unpicked()?.id ?? null,
    rows: (needed) =>
      needed.map((item) => ({
        key: item.key,
        name: item.onList?.name ?? item.name,
        amount: item.needed,
        meals: mealsAskingFor(item.lines, lunches),
        there: item.onList?.checked === false,
        tickedOff: item.onList?.checked ? { amount: item.onList.quantity } : null,
        mismatch: item.mismatch,
      })),
    send: (keys, needed) => {
      if (!list) return;
      memory.remember(list.id);
      sendLists.send(
        list,
        needed.flatMap((item) => (keys.has(item.key) ? item.lines : [])),
      );
    },
  };
}

/** "Everything's on Groceries", and how many amounts there fall short */
function alreadySub(already: AlreadyOn): string {
  const everything = alreadyText(already);
  const { short } = already;
  if (short.length === 0) return everything;
  return `${everything}, ${short.length === 1 ? "1 amount" : `${short.length} amounts`} to check`;
}

function lunchCount(count: number): string {
  return `Ingredients for ${count === 1 ? "1 lunch" : `${count} lunches`}`;
}

/** The meals that ask for any of `lines`, each named once: "Lasagne, Pumpkin soup" */
function mealsAskingFor(lines: readonly string[], meals: readonly ShopMeal[]): string {
  const names = meals
    .filter((meal) => meal.ingredients.some((line) => lines.includes(line)))
    .map((meal) => meal.name);
  return [...new Set(names)].join(", ");
}
