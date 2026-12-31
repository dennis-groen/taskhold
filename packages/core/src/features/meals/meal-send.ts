import { readStorage, writeStorage } from "../../lib/device-storage.ts";

import type { Meal } from "./meals.api.ts";

export type ListChoice = { id: string; name: string };

export type AlreadyOn = {
  list: ListChoice;
  short: string[];
  inCart: "none" | "some" | "all";
};

export type SendLists = {
  lists: readonly ListChoice[];
  holding: (lines: readonly string[]) => AlreadyOn | null;
  send: (list: ListChoice, lines: readonly string[]) => void;
};

export type ShopMeal = Pick<Meal, "name" | "ingredients">;

export type NeededLine = {
  key: string;
  name: string;
  needed: string | null;
  lines: readonly string[];
  onList: { name: string; checked: boolean; quantity: string | null } | null | undefined;
  mismatch: { listed: string | null; needed: string } | null;
};

type ListMemory = { last: () => string | null; remember: (listId: string) => void };

const KEY = "taskhold:meals-list";

const onDevice: ListMemory = {
  last: () => readStorage(KEY),
  remember: (listId) => void writeStorage(KEY, listId),
};

export function lastSentFirst<List extends { id: string }>(
  lists: readonly List[],
  memory: ListMemory = onDevice,
): List[] {
  const last = memory.last();
  return lists.toSorted((a, b) => Number(b.id === last) - Number(a.id === last));
}

function sendTarget(lists: readonly ListChoice[], memory: ListMemory): ListChoice | null {
  const [only, ...others] = lists;
  if (only && others.length === 0) return only;
  const last = memory.last();
  return lists.find((list) => list.id === last) ?? null;
}

export function alreadyText({ list, inCart }: AlreadyOn): string {
  if (inCart === "all") return "Everything's in the cart";
  return `Everything's on ${list.name}${inCart === "some" ? " or in the cart" : ""}`;
}

export type LunchSend = {
  already: AlreadyOn | null;
  target: ListChoice | null;
  choices: ListChoice[];
  send: (list: ListChoice) => void;
};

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
      ({ id }) => id !== already?.list.id || already.inCart !== "none",
    ),
    send: (list) => {
      memory.remember(list.id);
      sendLists.send(list, ingredients);
    },
  };
}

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
  title: string;
  row: { tone: "plain" | "accent"; sub: string };
  list: ListChoice | undefined;
  pickOnOpen: () => string | null;
  rows: (needed: readonly NeededLine[]) => ReviewRow[];
  send: (keys: ReadonlySet<string>, needed: readonly NeededLine[]) => void;
};

export function weekSend(
  sendLists: SendLists,
  {
    lunches,
    weekName,
    picked,
  }: {
    lunches: readonly ShopMeal[];
    weekName: string;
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

function alreadySub(already: AlreadyOn): string {
  const everything = alreadyText(already);
  const { short } = already;
  if (short.length === 0) return everything;
  return `${everything}, ${short.length === 1 ? "1 amount" : `${short.length} amounts`} to check`;
}

function lunchCount(count: number): string {
  return `Ingredients for ${count === 1 ? "1 lunch" : `${count} lunches`}`;
}

function mealsAskingFor(lines: readonly string[], meals: readonly ShopMeal[]): string {
  const names = meals
    .filter((meal) => meal.ingredients.some((line) => lines.includes(line)))
    .map((meal) => meal.name);
  return [...new Set(names)].join(", ");
}
