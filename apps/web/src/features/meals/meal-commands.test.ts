// What each thing a person does to the household's meals sends and says
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { offerUndo } from "@/lib/feedback.ts";
import { registerChanges } from "@/lib/offline-changes.ts";

import { mealCommands } from "./meal-commands.ts";
import type { MealsData } from "./meals.api.ts";
import { mealChanges } from "./meals.changes.ts";
import { mealsQuery } from "./meals.queries.ts";

const api = vi.hoisted(() => ({
  planMeal: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  updatePlannedMeal: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  deletePlannedMeal: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  updateMeal: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock("./meals.api.ts", () => ({ ...api, fetchMeals: vi.fn() }));
vi.mock("@/lib/feedback.ts", () => ({ changeFailed: vi.fn(), offerUndo: vi.fn() }));

const sam = { id: "sam", name: "Sam Lee", image: null };
// Tuesday 1 and Wednesday 2 December 2026
const tuesday = "2026-12-01";
const wednesday = "2026-12-02";

const data: MealsData = {
  meals: [
    { id: "lasagne", name: "Lasagne", ingredients: ["2 onions"], note: null, forgotten: false },
    { id: "curry", name: "Green curry", ingredients: [], note: null, forgotten: true },
  ],
  plannedMeals: [{ id: "p-lasagne", mealId: "lasagne", day: tuesday, cook: sam }],
};

function appClient() {
  const queryClient = new QueryClient();
  registerChanges(queryClient, mealChanges);
  queryClient.setQueryData(mealsQuery().queryKey, data);
  return queryClient;
}

const mealsIn = (queryClient: QueryClient) => queryClient.getQueryData(mealsQuery().queryKey);

/** Lets the change's send and what follows it run */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.resetAllMocks();
  for (const send of Object.values(api)) send.mockResolvedValue({});
});

describe("planning a day", () => {
  it("plans the household's meal with that name, bringing back a forgotten one", async () => {
    const queryClient = appClient();
    mealCommands(queryClient).plan(wednesday, " green CURRY ");
    await settled();

    expect(api.planMeal).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        day: wednesday,
        meal: { id: "curry", name: "Green curry" },
        cookId: null,
      }),
    );
    expect(mealsIn(queryClient)?.meals.find((meal) => meal.id === "curry")?.forgotten).toBe(false);
    expect(offerUndo).not.toHaveBeenCalled();
  });

  it("makes a new meal for a new name", async () => {
    const queryClient = appClient();
    const plannedId = mealCommands(queryClient).plan(wednesday, "Tacos");
    await settled();

    // The page opens what was just planned, for its cook and ingredients
    expect(mealsIn(queryClient)?.plannedMeals.find((p) => p.id === plannedId)?.day).toBe(wednesday);

    expect(mealsIn(queryClient)?.meals.map((meal) => meal.name)).toContain("Tacos");
    expect(mealsIn(queryClient)?.plannedMeals).toHaveLength(2);
  });

  it("does nothing for an empty name", () => {
    expect(mealCommands(appClient()).plan(wednesday, "  ")).toBeNull();
    expect(api.planMeal).not.toHaveBeenCalled();
  });

  it("offers Undo when it takes a planned day's place, which puts the old meal back", async () => {
    const queryClient = appClient();
    mealCommands(queryClient).plan(tuesday, "Tacos");
    await settled();

    expect(offerUndo).toHaveBeenCalledExactlyOnceWith(
      "Tacos instead of Lasagne",
      expect.any(Function),
      { detail: "Tuesday" },
    );
    const tacosPlanId = mealsIn(queryClient)?.plannedMeals.find((p) => p.day === tuesday)?.id;
    vi.mocked(offerUndo).mock.calls[0]?.[1]();
    await settled();
    // It may only take back the Tacos plan it replaced, not one a housemate made meanwhile
    expect(api.planMeal).toHaveBeenLastCalledWith({
      id: "p-lasagne",
      day: tuesday,
      meal: { id: "lasagne", name: "Lasagne" },
      cookId: "sam",
      replaces: expect.any(String) as unknown,
    });
    expect(api.planMeal.mock.lastCall?.[0]).toMatchObject({ replaces: tacosPlanId });
    expect(mealsIn(queryClient)?.plannedMeals).toEqual(data.plannedMeals);
  });
});

describe("moving and clearing", () => {
  it("swaps with a planned day, and Undo moves it back", async () => {
    const queryClient = appClient();
    mealCommands(queryClient).plan(wednesday, "Tacos");
    await settled();
    mealCommands(queryClient).move("p-lasagne", wednesday);
    await settled();

    const days = () => mealsIn(queryClient)?.plannedMeals.map((p) => [p.mealId, p.day]);
    expect(days()).toContainEqual(["lasagne", wednesday]);
    expect(offerUndo).toHaveBeenLastCalledWith("Lasagne moved to Wednesday", expect.any(Function), {
      detail: "Tacos moved to Tuesday",
    });
    vi.mocked(offerUndo).mock.lastCall?.[1]();
    await settled();
    expect(api.updatePlannedMeal).toHaveBeenLastCalledWith("p-lasagne", { day: tuesday });
    expect(days()).toContainEqual(["lasagne", tuesday]);
  });

  it("clears a day with Undo, which plans it again with its cook", async () => {
    const queryClient = appClient();
    mealCommands(queryClient).clear("p-lasagne");
    await settled();

    expect(api.deletePlannedMeal).toHaveBeenCalledExactlyOnceWith("p-lasagne");
    expect(mealsIn(queryClient)?.plannedMeals).toEqual([]);
    expect(offerUndo).toHaveBeenCalledWith("Tuesday cleared", expect.any(Function), {
      detail: "Lasagne",
    });
    vi.mocked(offerUndo).mock.lastCall?.[1]();
    await settled();
    expect(mealsIn(queryClient)?.plannedMeals).toEqual(data.plannedMeals);
    expect(api.planMeal).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: "p-lasagne", replaces: null }),
    );
  });

  it("leaves a day a housemate planned before Undo, and the API's refusal says so", async () => {
    const queryClient = appClient();
    mealCommands(queryClient).clear("p-lasagne");
    await settled();
    const housemates = { id: "p-curry", mealId: "curry", day: tuesday, cook: null };
    queryClient.setQueryData(
      mealsQuery().queryKey,
      (current) => current && { ...current, plannedMeals: [housemates] },
    );

    vi.mocked(offerUndo).mock.lastCall?.[1]();
    await settled();
    expect(mealsIn(queryClient)?.plannedMeals).toEqual([housemates]);
  });
});

describe("editing a meal", () => {
  it("sends only what changed, with ingredients one per line", async () => {
    mealCommands(appClient()).edit("lasagne", {
      name: "Lasagne",
      ingredients: "2 onions\n\n feta \n",
      note: "",
    });
    await settled();
    expect(api.updateMeal).toHaveBeenCalledExactlyOnceWith("lasagne", {
      ingredients: ["2 onions", "feta"],
    });
  });

  it("sends nothing when nothing changed", () => {
    mealCommands(appClient()).edit("lasagne", {
      name: "Lasagne",
      ingredients: "2 onions",
      note: "",
    });
    expect(api.updateMeal).not.toHaveBeenCalled();
  });

  it("forgets a meal with Undo", async () => {
    mealCommands(appClient()).forget("lasagne");
    await settled();
    expect(api.updateMeal).toHaveBeenCalledExactlyOnceWith("lasagne", { forgotten: true });
    expect(offerUndo).toHaveBeenCalledWith("Lasagne forgotten", expect.any(Function), {
      detail: "It's out of Cook again. Planning it again brings it back.",
    });
  });
});
