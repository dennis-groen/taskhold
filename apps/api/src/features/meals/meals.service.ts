// Business rules for meals: what the household has for lunch each day. Every member can see and
// change every meal and planned meal; nobody else can, and another household's looks the same as
// one that doesn't exist.
//
// A meal is kept once and planned by reference (docs/adr/0006-a-meal-is-kept-once.md), and a
// household has one meal per name (meal-name.ts). The wide event only gets ids and counts.
import { annotate } from "../../lib/wide-event.ts";
import * as householdsService from "../households/households.service.ts";
import { mealKey } from "./meal-name.ts";
import * as mealsRepo from "./meals.repo.ts";
import {
  cookNotMember,
  dayOutOfRange,
  dayTaken,
  mealIdTaken,
  mealLimitReached,
  mealNameTaken,
  mealNotFound,
  plannedMealIdTaken,
  plannedMealNotFound,
} from "./meals.errors.ts";
import type {
  Meal,
  PlanMealInput,
  PlannedMeal,
  UpdateMealInput,
  UpdatePlannedMealInput,
} from "./meals.schema.ts";

// Far above what a household cooks; it keeps one account from filling the shared database
const MAX_MEALS = 500;

/** Planned meals are kept and planned up to a year either side of today */
const DAYS_KEPT = 366;

const writeHousehold = householdsService.householdWrites("meals");

/**
 * Every write to a household's meals goes through here (see householdWrites). The household's
 * meal writes take turns (holdMeals), since each checks a day or a name before changing it.
 */
function writeMeals<T>(
  userId: string,
  work: (scope: householdsService.HouseholdScope) => Promise<T>,
): Promise<T> {
  return writeHousehold(userId, async (scope) => {
    await mealsRepo.holdMeals(scope.householdId, scope.tx);
    return work(scope);
  });
}

export async function getMeals(
  userId: string,
): Promise<{ meals: Meal[]; plannedMeals: PlannedMeal[] }> {
  const household = await householdsService.getMembershipOf(userId);
  const [meals, plannedMeals] = await Promise.all([
    mealsRepo.findMeals(household.id),
    mealsRepo.findPlannedMeals(household.id, utcToday().subtract({ days: DAYS_KEPT })),
  ]);
  annotate("meals", { count: meals.length, planned_count: plannedMeals.length });
  return { meals: meals.map(toMeal), plannedMeals };
}

/**
 * Plans `input.day`'s lunch: the household's meal with that name, or a new one. Whatever was
 * planned on that day makes way. Planning a forgotten meal brings it back to Cook again. A retry
 * of a plan that already got in answers with it, whatever has changed since.
 */
export function planMeal(
  userId: string,
  input: PlanMealInput,
): Promise<{ plannedMeal: PlannedMeal; meal: Meal }> {
  annotate("meals", { planned_meal_id: input.id });
  checkDay(input.day);
  return writeMeals(userId, async (scope) => {
    const { householdId, tx } = scope;
    const ref = { householdId, plannedMealId: input.id };
    const existing = await mealsRepo.findPlannedMeal(ref, tx);
    if (existing)
      return { plannedMeal: existing, meal: await getMeal(householdId, existing.mealId, tx) };

    const cookId = input.cookId ?? null;
    if (cookId) await checkCook(householdId, cookId, tx);
    const mealId = await mealFor(householdId, input.meal, tx);

    const before = await mealsRepo.findPlannedOn(householdId, input.day, tx);
    if (before && input.replaces !== undefined && before.id !== input.replaces) {
      throw dayTaken((await getMeal(householdId, before.mealId, tx)).name);
    }
    if (before) await mealsRepo.deletePlannedMeal({ householdId, plannedMealId: before.id }, tx);
    const inserted = await mealsRepo.insertPlannedMeal(
      {
        id: input.id,
        householdId,
        mealId,
        day: input.day,
        cookId,
      },
      tx,
    );
    // Lunches are kept for a year; a plan clears out what's older
    await mealsRepo.deletePlannedMealsBefore(
      householdId,
      utcToday().subtract({ days: DAYS_KEPT }),
      tx,
    );
    if (!inserted) throw plannedMealIdTaken();
    scope.changed();

    const plannedMeal = await mealsRepo.findPlannedMeal(ref, tx);
    if (!plannedMeal) throw plannedMealNotFound();
    return { plannedMeal, meal: await getMeal(householdId, mealId, tx) };
  });
}

/**
 * Moves a planned meal to another day, swapping with whatever is planned there, or changes its
 * cook.
 */
export function updatePlannedMeal(
  userId: string,
  plannedMealId: string,
  changes: UpdatePlannedMealInput,
): Promise<PlannedMeal> {
  annotate("meals", { planned_meal_id: plannedMealId });
  if (changes.day) checkDay(changes.day);
  return writeMeals(userId, async (scope) => {
    const { householdId, tx } = scope;
    const ref = { householdId, plannedMealId };
    const current = await mealsRepo.findStoredPlannedMeal(ref, tx);
    if (!current) throw plannedMealNotFound();
    if (changes.cookId) await checkCook(householdId, changes.cookId, tx);
    const moving = changes.day !== undefined && !changes.day.equals(current.day);
    const newCook = changes.cookId !== undefined && changes.cookId !== current.cookId;

    if (moving && changes.day) {
      const other = await mealsRepo.findPlannedOn(householdId, changes.day, tx);
      if (other) await mealsRepo.deletePlannedMeal({ householdId, plannedMealId: other.id }, tx);
      await mealsRepo.updatePlannedMeal(ref, { day: changes.day }, tx);
      if (other) {
        await mealsRepo.insertPlannedMeal({ ...other, householdId, day: current.day }, tx);
      }
    }
    if (newCook) await mealsRepo.updatePlannedMeal(ref, { cookId: changes.cookId }, tx);
    // A change to what's already there tells nobody
    if (moving || newCook) scope.changed();

    const record = await mealsRepo.findPlannedMeal(ref, tx);
    if (!record) throw plannedMealNotFound();
    return record;
  });
}

/** Clears a day. The meal itself stays. Clearing one that's already gone succeeds. */
export async function deletePlannedMeal(userId: string, plannedMealId: string): Promise<void> {
  annotate("meals", { planned_meal_id: plannedMealId });
  await writeMeals(userId, async (scope) => {
    const ref = { householdId: scope.householdId, plannedMealId };
    if (await mealsRepo.deletePlannedMeal(ref, scope.tx)) scope.changed();
  });
}

/**
 * Renames a meal, changes its ingredients or note, or forgets it (or takes that back). The change
 * shows on every day it's planned. A name another meal has is refused, never merged.
 */
export function updateMeal(
  userId: string,
  mealId: string,
  changes: UpdateMealInput,
): Promise<Meal> {
  annotate("meals", { meal_id: mealId });
  return writeMeals(userId, async (scope) => {
    const { householdId, tx } = scope;
    const ref = { householdId, mealId };
    if (!(await mealsRepo.findMeal(ref, tx))) throw mealNotFound();

    let nameKey: string | undefined;
    if (changes.name !== undefined) {
      nameKey = mealKey(changes.name);
      const sameName = await mealsRepo.findMealByKey(householdId, nameKey, tx);
      if (sameName && sameName.id !== mealId) throw mealNameTaken(sameName.name);
    }
    await mealsRepo.updateMeal(
      ref,
      {
        name: changes.name,
        nameKey,
        ingredients: changes.ingredients,
        note: changes.note,
        ...(changes.forgotten !== undefined && {
          forgottenAt: changes.forgotten ? Temporal.Now.instant() : null,
        }),
      },
      tx,
    );
    scope.changed();
    return getMeal(householdId, mealId, tx);
  });
}

/**
 * The household's meal `meal.id` when it has it (an Undo putting a day back, even after a rename),
 * else its meal called `meal.name`, else a new one made with `meal.id`
 */
async function mealFor(
  householdId: string,
  meal: PlanMealInput["meal"],
  tx: householdsService.HouseholdScope["tx"],
): Promise<string> {
  const nameKey = mealKey(meal.name);
  const named =
    (await mealsRepo.findMeal({ householdId, mealId: meal.id }, tx)) ??
    (await mealsRepo.findMealByKey(householdId, nameKey, tx));
  if (named) {
    if (named.forgottenAt) {
      await mealsRepo.updateMeal({ householdId, mealId: named.id }, { forgottenAt: null }, tx);
    }
    return named.id;
  }
  if ((await mealsRepo.countMeals(householdId, tx)) >= MAX_MEALS) throw mealLimitReached();
  if (await mealsRepo.insertMeal({ id: meal.id, householdId, name: meal.name, nameKey }, tx)) {
    return meal.id;
  }
  // Not inserted: the name was taken meanwhile, or the id belongs to another meal
  const raced = await mealsRepo.findMealByKey(householdId, nameKey, tx);
  if (raced) return raced.id;
  throw mealIdTaken();
}

async function getMeal(
  householdId: string,
  mealId: string,
  tx: householdsService.HouseholdScope["tx"],
): Promise<Meal> {
  const record = await mealsRepo.findMeal({ householdId, mealId }, tx);
  if (!record) throw mealNotFound();
  return toMeal(record);
}

async function checkCook(
  householdId: string,
  cookId: string,
  tx: householdsService.HouseholdScope["tx"],
): Promise<void> {
  if (!(await householdsService.isMemberOf(householdId, cookId, tx))) throw cookNotMember();
}

function checkDay(day: Temporal.PlainDate): void {
  const days = utcToday().until(day, { largestUnit: "days" }).days;
  if (Math.abs(days) > DAYS_KEPT) throw dayOutOfRange();
}

function utcToday(): Temporal.PlainDate {
  return Temporal.Now.plainDateISO("UTC");
}

function toMeal(record: mealsRepo.MealRecord): Meal {
  return {
    id: record.id,
    name: record.name,
    ingredients: record.ingredients,
    note: record.note,
    forgotten: record.forgottenAt !== null,
  };
}
