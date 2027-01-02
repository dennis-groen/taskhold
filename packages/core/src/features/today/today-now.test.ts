import { describe, expect, it } from "vitest";

import { nowLines, whoIsOut, type HouseholdNow } from "./today-now.ts";

const alex = { id: "alex", name: "Alex Smit" };
const sam = { id: "sam", name: "Sam de Wit" };
const meals = [
  { id: "curry", name: "Veggie curry" },
  { id: "soup", name: "Pumpkin soup" },
];

const now = (fields: Partial<HouseholdNow> = {}): HouseholdNow => ({
  viewerId: alex.id,
  alone: false,
  today: "2026-11-09",
  time: "09:30",
  meals,
  plannedMeals: [],
  shopping: [],
  away: [],
  ...fields,
});

const words = (lines: { title: string; detail: string }[]) =>
  lines.map(({ title, detail }) => [title, detail]);

describe("the lunch line", () => {
  const plannedMeals = [
    { day: "2026-11-09", mealId: "curry", cook: sam },
    { day: "2026-11-10", mealId: "soup", cook: alex },
  ];

  it("is about today until 14:00, and about tomorrow from then on", () => {
    const before = nowLines(now({ plannedMeals, time: "13:59" }));
    const after = nowLines(now({ plannedMeals, time: "14:00" }));
    expect(words(before.top)).toEqual([["Veggie curry", "Lunch · Sam's cooking"]]);
    expect(words(after.top)).toEqual([["You cook lunch tomorrow", "Pumpkin soup"]]);
  });

  it("leads with the meal when nobody is down to cook, or you live alone", () => {
    const lunch = { day: "2026-11-09", mealId: "curry" };
    const nobody = nowLines(now({ plannedMeals: [{ ...lunch, cook: null }] }));
    const alone = nowLines(now({ plannedMeals: [{ ...lunch, cook: alex }], alone: true }));
    expect(words(nobody.top)).toEqual([["Veggie curry", "Lunch"]]);
    expect(words(alone.top)).toEqual([["Veggie curry", "Lunch"]]);
  });

  it("offers to plan today's only to a household that has planned lately", () => {
    const planned = (day: string, time?: string) =>
      nowLines(now({ plannedMeals: [{ day, mealId: "curry", cook: null }], ...(time && { time }) }))
        .top;
    expect(planned("2026-10-26")).toEqual([
      expect.objectContaining({
        title: "No lunch planned",
        detail: "Plan it",
        goesTo: { page: "meals", day: "2026-11-09", plan: true },
      }),
    ]);
    expect(planned("2026-10-25")).toEqual([]);
    expect(planned("2026-10-26", "15:00")).toEqual([]);
    expect(nowLines(now()).top).toEqual([]);
  });
});

it("puts your own shopping first, and asks for additions to a housemate's", () => {
  const { top } = nowLines(
    now({
      shopping: [
        { listId: "a", listName: "Groceries", who: "Noor is out shopping", yours: false },
        { listId: "b", listName: "Drugstore", who: "You're out shopping", yours: true },
      ],
    }),
  );
  expect(top.map(({ title, detail, asks }) => [title, detail, asks])).toEqual([
    ["You're out shopping", "Drugstore", false],
    ["Noor is out shopping", "Add to Groceries", true],
  ]);
});

it("tells who's away up top on the first and last day, and under the tasks in between", () => {
  const trip = {
    id: "trip",
    firstDay: "2026-11-09",
    lastDay: "2026-11-13",
    headline: "Sam is away",
    when: "Back Sat 14 Nov",
  };
  const on = (today: string) => {
    const { top, below } = nowLines(now({ today, away: [trip] }));
    return [top.length, below.length];
  };
  expect(on("2026-11-08")).toEqual([0, 0]);
  expect(on("2026-11-09")).toEqual([1, 0]);
  expect(on("2026-11-11")).toEqual([0, 1]);
  expect(on("2026-11-13")).toEqual([1, 0]);
  expect(on("2026-11-14")).toEqual([0, 0]);
});

it("has everyone out shopping or away today, and no one whose trip is still to come", () => {
  const shopping = [{ shoppers: [{ id: "noor" }] }];
  const away = [
    { firstDay: "2026-11-08", lastDay: "2026-11-09", memberIds: ["sam"] },
    { firstDay: "2026-11-10", lastDay: "2026-11-12", memberIds: ["alex"] },
  ];
  expect([...whoIsOut({ shopping, away }, "2026-11-09")]).toEqual(["noor", "sam"]);
});
