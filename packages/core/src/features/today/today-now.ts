import { firstName, type PersonSummary } from "../../lib/shared-with.ts";

export type NowLine = {
  id: string;
  about: "lunch" | "shopping" | "away";
  title: string;
  detail: string;
  asks: boolean;
  goesTo:
    | { page: "list"; listId: string; adds: boolean }
    | { page: "meals"; day: string; plan: boolean }
    | { page: "away" };
};

type PlannedLunch = { day: string; mealId: string; cook: PersonSummary | null };

export type HouseholdNow = {
  viewerId: string;
  alone: boolean;
  today: string;
  time: string;
  meals: readonly { id: string; name: string }[];
  plannedMeals: readonly PlannedLunch[];
  shopping: readonly { listId: string; listName: string; who: string; yours: boolean }[];
  away: readonly {
    id: string;
    firstDay: string;
    lastDay: string;
    headline: string;
    when: string;
  }[];
};

const LUNCH_IS_OVER = "14:00";
const PLANS_LUNCH_DAYS = 14;

export function nowLines(now: HouseholdNow): { top: NowLine[]; below: NowLine[] } {
  const away = now.away.filter(({ firstDay, lastDay }) => isOn(now.today, firstDay, lastDay));
  const isNews = (trip: { firstDay: string; lastDay: string }) =>
    now.today === trip.firstDay || now.today === trip.lastDay;
  return {
    top: [...lunchLine(now), ...shoppingLines(now), ...away.filter(isNews).map(awayLine)],
    below: away.filter((trip) => !isNews(trip)).map(awayLine),
  };
}

export function whoIsOut(
  {
    shopping,
    away,
  }: {
    shopping: readonly { shoppers: readonly { id: string }[] }[];
    away: readonly { firstDay: string; lastDay: string; memberIds: readonly string[] }[];
  },
  today: string,
): ReadonlySet<string> {
  return new Set([
    ...shopping.flatMap(({ shoppers }) => shoppers.map(({ id }) => id)),
    ...away
      .filter(({ firstDay, lastDay }) => isOn(today, firstDay, lastDay))
      .flatMap(({ memberIds }) => memberIds),
  ]);
}

const isOn = (day: string, first: string, last: string) => first <= day && day <= last;

const daysFrom = (day: string, days: number) =>
  Temporal.PlainDate.from(day).add({ days }).toString();

function lunchLine({ viewerId, alone, today, time, meals, plannedMeals }: HouseholdNow): NowLine[] {
  const over = time >= LUNCH_IS_OVER;
  const day = over ? daysFrom(today, 1) : today;
  const lunch = over ? "Lunch tomorrow" : "Lunch";
  const planned = plannedMeals.find((each) => each.day === day);
  const name = meals.find((meal) => meal.id === planned?.mealId)?.name;
  const line = { id: "lunch", about: "lunch" as const };

  if (!planned || !name) {
    const since = daysFrom(today, -PLANS_LUNCH_DAYS);
    const usesMeals = plannedMeals.some((each) => since <= each.day && each.day < today);
    if (over || !usesMeals) return [];
    return [
      {
        ...line,
        title: "No lunch planned",
        detail: "Plan it",
        asks: true,
        goesTo: { page: "meals", day, plan: true },
      },
    ];
  }

  const goesTo = { page: "meals" as const, day, plan: false };
  const { cook } = planned;
  if (cook?.id === viewerId && !alone) {
    const title = over ? "You cook lunch tomorrow" : "You cook lunch";
    return [{ ...line, title, detail: name, asks: false, goesTo }];
  }
  const cooking = cook && cook.id !== viewerId ? ` · ${firstName(cook.name)}'s cooking` : "";
  return [{ ...line, title: name, detail: `${lunch}${cooking}`, asks: false, goesTo }];
}

function shoppingLines({ shopping }: HouseholdNow): NowLine[] {
  return shopping
    .toSorted((a, b) => Number(b.yours) - Number(a.yours))
    .map(({ listId, listName, who, yours }) => ({
      id: listId,
      about: "shopping",
      title: who,
      detail: yours ? listName : `Add to ${listName}`,
      asks: !yours,
      goesTo: { page: "list", listId, adds: !yours },
    }));
}

function awayLine({ id, headline, when }: HouseholdNow["away"][number]): NowLine {
  return {
    id,
    about: "away",
    title: headline,
    detail: when,
    asks: false,
    goesTo: { page: "away" },
  };
}
