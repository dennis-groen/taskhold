import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { db } from "../../db/db.ts";
import { watch, type FeedEvent } from "../live/live-changes.ts";
import { meal as mealTable, plannedMeal as plannedMealTable } from "./meals.table.ts";

import {
  errorCode,
  householdWith,
  json,
  signUp,
  utcToday,
  type TestUser,
} from "../../../test/harness.ts";

const today = utcToday();

function plan(
  person: TestUser,
  {
    name = "Lasagne",
    day = today,
    id = randomUUID(),
    cookId,
  }: {
    name?: string;
    day?: Temporal.PlainDate;
    id?: string;
    cookId?: string | null;
  } = {},
) {
  return person.api.meals.planned.$post({
    json: {
      id,
      day: day.toString(),
      meal: { id: randomUUID(), name },
      ...(cookId !== undefined && { cookId }),
    },
  });
}

async function planned(person: TestUser, options: Parameters<typeof plan>[1] = {}) {
  return json(await plan(person, options), 201);
}

async function mealsOf(person: TestUser) {
  return json(await person.api.meals.$get(), 200);
}

function editMeal(person: TestUser, mealId: string, changes: Record<string, unknown>) {
  return person.api.meals[":mealId"].$patch({ param: { mealId }, json: changes });
}

function editPlanned(
  person: TestUser,
  plannedMealId: string,
  changes: { day?: string; cookId?: string | null },
) {
  return person.api.meals.planned[":plannedMealId"].$patch({
    param: { plannedMealId },
    json: changes,
  });
}

describe("planning lunch", () => {
  it("plans a new meal on a day, and every member sees it", async () => {
    const [owner, member] = [await signUp(), await signUp()];
    await householdWith(owner, member);
    const { meal, plannedMeal } = await planned(owner, { name: "Lasagne" });

    const seen = await mealsOf(member);
    expect(seen.meals).toEqual([
      { id: meal.id, name: "Lasagne", ingredients: [], note: null, forgotten: false },
    ]);
    expect(seen.plannedMeals).toEqual([
      { id: plannedMeal.id, mealId: meal.id, day: today.toString(), cook: null },
    ]);
  });

  it("plans the existing meal when a name differs only in case or accents", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const first = await planned(owner, { name: "Crème brûlée" });
    const again = await planned(owner, { name: "creme brulee", day: today.add({ days: 1 }) });

    expect(again.meal.id).toBe(first.meal.id);
    expect((await mealsOf(owner)).meals).toHaveLength(1);
  });

  it("gives a day that's already planned the new meal instead", async () => {
    const owner = await signUp();
    await householdWith(owner);
    await planned(owner, { name: "Lasagne" });
    const curry = await planned(owner, { name: "Curry" });

    const { plannedMeals, meals } = await mealsOf(owner);
    expect(plannedMeals.map((p) => p.mealId)).toEqual([curry.meal.id]);
    // The meal it replaced stays, for Cook again
    expect(meals.map((m) => m.name)).toEqual(["Curry", "Lasagne"]);
  });

  it("answers a retried plan with what was planned, making nothing twice", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const id = randomUUID();
    const first = await planned(owner, { id });
    const retry = await planned(owner, { id, name: "Something else" });

    expect(retry).toEqual(first);
    expect((await mealsOf(owner)).meals).toHaveLength(1);
  });

  it("refuses days more than a year away", async () => {
    const owner = await signUp();
    await householdWith(owner);
    expect(await errorCode(await plan(owner, { day: today.add({ days: 400 }) }), 400)).toBe(
      "DAY_OUT_OF_RANGE",
    );
  });

  it("brings a forgotten meal back to Cook again when it's planned", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const { meal } = await planned(owner, { day: today.subtract({ days: 7 }) });
    await json(await editMeal(owner, meal.id, { forgotten: true }), 200);
    expect((await mealsOf(owner)).meals[0]?.forgotten).toBe(true);

    await planned(owner, { name: "lasagne" });
    expect((await mealsOf(owner)).meals[0]?.forgotten).toBe(false);
  });
});

describe("housemates at the same moment", () => {
  it("both plan one day: both get in, and the day has one lunch", async () => {
    const [owner, member] = [await signUp(), await signUp()];
    await householdWith(owner, member);
    for (let days = 1; days <= 5; days++) {
      const day = today.add({ days });
      const responses = await Promise.all([
        plan(owner, { day, name: "Lasagne" }),
        plan(member, { day, name: "Tacos" }),
      ]);
      expect(responses.map((response) => response.status)).toEqual([201, 201]);
    }
    const { plannedMeals } = await mealsOf(owner);
    expect(plannedMeals.filter((p) => p.day > today.toString())).toHaveLength(5);
  });

  it("one moves a lunch onto a day the other plans: both get in", async () => {
    const [owner, member] = [await signUp(), await signUp()];
    await householdWith(owner, member);
    for (let days = 1; days <= 5; days++) {
      const from = today.add({ days });
      const to = today.subtract({ days });
      const { plannedMeal } = await planned(owner, { day: from, name: "Lasagne" });
      const responses = await Promise.all([
        editPlanned(owner, plannedMeal.id, { day: to.toString() }),
        plan(member, { day: to, name: "Tacos" }),
      ]);
      expect(responses.map((response) => response.status)).toEqual([200, 201]);
    }
  });

  it("both rename a meal to one name: one gets it, the other is told", async () => {
    const [owner, member] = [await signUp(), await signUp()];
    await householdWith(owner, member);
    for (let round = 0; round < 5; round++) {
      const first = await planned(owner, { day: today.add({ days: 1 }), name: `Soup ${round}` });
      const second = await planned(owner, { day: today.add({ days: 2 }), name: `Stew ${round}` });
      const responses = await Promise.all([
        editMeal(owner, first.meal.id, { name: `Curry ${round}` }),
        editMeal(member, second.meal.id, { name: `curry ${round}` }),
      ]);
      expect(responses.map((response) => response.status).toSorted((a, b) => a - b)).toEqual([
        200, 409,
      ]);
    }
  });
});

describe("telling the household", () => {
  it("tells nobody when a change changes nothing", async () => {
    const owner = await signUp();
    const { id: householdId } = await householdWith(owner);
    const { plannedMeal } = await planned(owner, { day: today.add({ days: 1 }) });
    const listening = await heard(householdId);

    await json(await editPlanned(owner, plannedMeal.id, { day: plannedMeal.day }), 200);

    expect(await listening.changes()).toEqual([]);
  });
});

/** Collects the live changes announced to one household from now on. Other tests announce too. */
async function heard(householdId: string) {
  const events: FeedEvent[] = [];
  const stop = await watch((event) => events.push(event));
  return {
    changes: async () => {
      // Notifications arrive on another connection, a moment after the commit
      await new Promise((resolve) => setTimeout(resolve, 150));
      stop();
      return events.flatMap((event) =>
        event.type === "change" &&
        "householdId" in event.change &&
        event.change.householdId === householdId
          ? [event.change]
          : [],
      );
    },
  };
}

describe("putting a day back", () => {
  it("plans the same meal by its id, even after it was renamed", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const { meal } = await planned(owner, { name: "Lasagne" });
    await json(await editMeal(owner, meal.id, { name: "Veggie lasagne" }), 200);

    const back = await json(
      await owner.api.meals.planned.$post({
        json: {
          id: randomUUID(),
          day: today.add({ days: 2 }).toString(),
          meal: { id: meal.id, name: "Lasagne" },
        },
      }),
      201,
    );
    expect(back.meal).toMatchObject({ id: meal.id, name: "Veggie lasagne" });
    expect((await mealsOf(owner)).meals).toHaveLength(1);
  });
});

describe("Undo putting a day back", () => {
  it("puts a cleared day back while it's still empty", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const { meal, plannedMeal } = await planned(owner);
    await owner.api.meals.planned[":plannedMealId"].$delete({
      param: { plannedMealId: plannedMeal.id },
    });

    const back = await owner.api.meals.planned.$post({
      json: {
        id: plannedMeal.id,
        day: today.toString(),
        meal: { id: meal.id, name: meal.name },
        replaces: null,
      },
    });
    expect((await json(back, 201)).plannedMeal.id).toBe(plannedMeal.id);
  });

  it("leaves a day a housemate planned meanwhile as it is", async () => {
    const [owner, member] = [await signUp(), await signUp()];
    await householdWith(owner, member);
    const { meal, plannedMeal } = await planned(owner, { name: "Lasagne" });
    await owner.api.meals.planned[":plannedMealId"].$delete({
      param: { plannedMealId: plannedMeal.id },
    });
    const curry = await planned(member, { name: "Curry" });

    const back = await owner.api.meals.planned.$post({
      json: {
        id: plannedMeal.id,
        day: today.toString(),
        meal: { id: meal.id, name: meal.name },
        replaces: null,
      },
    });
    expect(back.status).toBe(409);
    expect(await back.json()).toMatchObject({
      error: {
        code: "DAY_TAKEN",
        message: "Curry is planned for that day now, so it was left as it is.",
      },
    });
    expect((await mealsOf(owner)).plannedMeals.map((p) => p.id)).toEqual([curry.plannedMeal.id]);
  });

  it("swaps back only the planned meal it replaced", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const lasagne = await planned(owner, { name: "Lasagne" });
    const curry = await planned(owner, { name: "Curry" });

    const back = await owner.api.meals.planned.$post({
      json: {
        id: lasagne.plannedMeal.id,
        day: today.toString(),
        meal: { id: lasagne.meal.id, name: "Lasagne" },
        replaces: curry.plannedMeal.id,
      },
    });
    await json(back, 201);
    expect((await mealsOf(owner)).plannedMeals.map((p) => p.mealId)).toEqual([lasagne.meal.id]);
  });
});

describe("how long lunches are kept", () => {
  it("deletes planned meals older than a year once someone plans a lunch", async () => {
    const owner = await signUp();
    const household = await householdWith(owner);
    const { meal } = await planned(owner, { day: today.add({ days: 1 }) });
    const old = randomUUID();
    await db.insert(plannedMealTable).values({
      id: old,
      householdId: household.id,
      mealId: meal.id,
      day: today.subtract({ days: 400 }),
    });

    await planned(owner, { name: "Curry" });
    const left = await db.select({ id: plannedMealTable.id }).from(plannedMealTable);
    expect(left.map((row) => row.id)).not.toContain(old);
  });
});

describe("how many meals a household keeps", () => {
  it("refuses a new meal at 500, but still plans one it has and answers a retry", async () => {
    const owner = await signUp();
    const household = await householdWith(owner);
    const retried = await planned(owner, { name: "Lasagne" });
    await db.insert(mealTable).values(
      Array.from({ length: 499 }, (_, i) => ({
        id: randomUUID(),
        householdId: household.id,
        name: `Meal ${i}`,
        nameKey: `meal ${i}`,
      })),
    );

    expect(
      await errorCode(
        await plan(owner, { name: "Something new", day: today.add({ days: 1 }) }),
        409,
      ),
    ).toBe("MEAL_LIMIT_REACHED");
    await planned(owner, { name: "meal 7", day: today.add({ days: 1 }) });
    expect(await planned(owner, { id: retried.plannedMeal.id })).toEqual(retried);
  });
});

describe("cooks", () => {
  it("names a member as cook, and nobody once they leave", async () => {
    const [owner, member] = [await signUp(), await signUp("Sam")];
    await householdWith(owner, member);
    const { plannedMeal } = await planned(owner, { cookId: member.id });
    expect(plannedMeal.cook).toMatchObject({ id: member.id, name: "Sam" });

    await json(await member.api.households.current.leave.$post(), 200);
    expect((await mealsOf(owner)).plannedMeals[0]?.cook).toBeNull();
  });

  it("doesn't make someone who left the cook again when they rejoin", async () => {
    const [owner, member] = [await signUp(), await signUp("Sam")];
    await householdWith(owner, member);
    await planned(owner, { cookId: member.id });
    await json(await member.api.households.current.leave.$post(), 200);

    const { household } = await json(await owner.api.households.current.$get(), 200);
    await json(
      await member.api.households.invites[":code"].accept.$post({
        param: { code: household.inviteCode },
      }),
      200,
    );
    expect((await mealsOf(owner)).plannedMeals[0]?.cook).toBeNull();

    // Naming them again makes them the cook
    const { plannedMeal } = await planned(owner, {
      name: "Curry",
      day: today.add({ days: 1 }),
      cookId: member.id,
    });
    expect(plannedMeal.cook?.id).toBe(member.id);
  });

  it("refuses a cook from outside the household", async () => {
    const [owner, stranger] = [await signUp(), await signUp()];
    await householdWith(owner);
    expect(await errorCode(await plan(owner, { cookId: stranger.id }), 400)).toBe(
      "COOK_NOT_MEMBER",
    );
  });
});

describe("moving and clearing days", () => {
  it("moves a planned meal to a free day", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const { plannedMeal } = await planned(owner);
    const tomorrow = today.add({ days: 1 }).toString();

    const moved = await json(await editPlanned(owner, plannedMeal.id, { day: tomorrow }), 200);
    expect(moved.plannedMeal.day).toBe(tomorrow);
  });

  it("swaps two planned meals when moving onto a planned day", async () => {
    const [owner, member] = [await signUp(), await signUp()];
    await householdWith(owner, member);
    const tomorrow = today.add({ days: 1 });
    const lasagne = await planned(owner, { name: "Lasagne", cookId: member.id });
    const curry = await planned(owner, { name: "Curry", day: tomorrow });

    await json(await editPlanned(owner, lasagne.plannedMeal.id, { day: tomorrow.toString() }), 200);

    const { plannedMeals } = await mealsOf(owner);
    expect(plannedMeals.map((p) => [p.id, p.day])).toEqual([
      [curry.plannedMeal.id, today.toString()],
      [lasagne.plannedMeal.id, tomorrow.toString()],
    ]);
    expect(plannedMeals[1]?.cook?.id).toBe(member.id);
  });

  it("clears a day, keeps the meal, and a retried clear succeeds", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const { plannedMeal } = await planned(owner);
    const clear = () =>
      owner.api.meals.planned[":plannedMealId"].$delete({
        param: { plannedMealId: plannedMeal.id },
      });

    expect((await clear()).status).toBe(204);
    expect((await clear()).status).toBe(204);
    const { meals, plannedMeals } = await mealsOf(owner);
    expect(plannedMeals).toEqual([]);
    expect(meals).toHaveLength(1);
  });
});

describe("editing meals", () => {
  it("changes ingredients and note for every day the meal is planned", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const { meal } = await planned(owner);
    await planned(owner, { name: "lasagne", day: today.add({ days: 7 }) });

    const edited = await json(
      await editMeal(owner, meal.id, {
        ingredients: [" 2 onions ", "", "feta"],
        note: "https://example.test/lasagne",
      }),
      200,
    );
    expect(edited.meal).toMatchObject({
      ingredients: ["2 onions", "feta"],
      note: "https://example.test/lasagne",
    });
  });

  it("refuses a name another meal has, and never merges them", async () => {
    const owner = await signUp();
    await householdWith(owner);
    await planned(owner, { name: "Lasagne" });
    const { meal } = await planned(owner, { name: "Pasta", day: today.add({ days: 1 }) });

    const response = await editMeal(owner, meal.id, { name: "LASAGNE" });
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: { code: "MEAL_NAME_TAKEN", message: "There's already a meal called Lasagne." },
    });
  });

  it("lets a meal change only the case of its own name", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const { meal } = await planned(owner, { name: "lasagne" });
    expect((await json(await editMeal(owner, meal.id, { name: "Lasagne" }), 200)).meal.name).toBe(
      "Lasagne",
    );
  });
});

describe("other households", () => {
  it("can't see or change this household's meals", async () => {
    const [owner, stranger] = [await signUp(), await signUp()];
    await householdWith(owner);
    await householdWith(stranger);
    const { meal, plannedMeal } = await planned(owner);

    expect((await mealsOf(stranger)).meals).toEqual([]);
    expect(await errorCode(await editMeal(stranger, meal.id, { name: "Mine" }), 404)).toBe(
      "MEAL_NOT_FOUND",
    );
    expect(
      await errorCode(await editPlanned(stranger, plannedMeal.id, { cookId: null }), 404),
    ).toBe("PLANNED_MEAL_NOT_FOUND");
    const cleared = await stranger.api.meals.planned[":plannedMealId"].$delete({
      param: { plannedMealId: plannedMeal.id },
    });
    expect(cleared.status).toBe(204);
    expect((await mealsOf(owner)).plannedMeals).toHaveLength(1);
    // Reusing another household's planned meal id is refused
    expect(await errorCode(await plan(stranger, { id: plannedMeal.id }), 409)).toBe(
      "PLANNED_MEAL_ID_TAKEN",
    );
    expect((await mealsOf(stranger)).meals).toEqual([]);
  });

  it("needs a household", async () => {
    const loner = await signUp();
    expect((await loner.api.meals.$get()).status).toBe(404);
  });
});
