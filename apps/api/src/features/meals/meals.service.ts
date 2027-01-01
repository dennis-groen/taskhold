import { noTransaction } from "../../db/db.ts";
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
import { moveDay, pickMeal, planDay, type MealOnFile } from "./week-plan.ts";
import type {
  Meal,
  PlanMealInput,
  PlannedMeal,
  UpdateMealInput,
  UpdatePlannedMealInput,
} from "./meals.schema.ts";

const MAX_MEALS = 500;

const DAYS_KEPT = 366;

const writeHousehold = householdsService.householdWrites("meals");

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
    mealsRepo.findMeals(household.id, noTransaction),
    mealsRepo.findPlannedMeals(
      household.id,
      utcToday().subtract({ days: DAYS_KEPT }),
      noTransaction,
    ),
  ]);
  annotate("meals", { count: meals.length, planned_count: plannedMeals.length });
  return { meals: meals.map(toMeal), plannedMeals };
}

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
    const before = existing ? null : await mealsRepo.findPlannedOn(householdId, input.day, tx);
    const plan = planDay(input, { sameId: existing, onDay: before });
    if (existing && plan.kind === "already")
      return { plannedMeal: existing, meal: await getMeal(householdId, existing.mealId, tx) };

    const cookId = input.cookId ?? null;
    if (cookId) await checkCook(householdId, cookId, tx);
    const mealId = await mealFor(householdId, input.meal, tx);

    if (plan.kind === "taken") {
      throw dayTaken((await getMeal(householdId, plan.by.mealId, tx)).name);
    }
    if (plan.kind === "plan" && plan.clears) {
      await mealsRepo.deletePlannedMeal({ householdId, plannedMealId: plan.clears.id }, tx);
    }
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
    const move = changes.day
      ? moveDay(current, changes.day, await mealsRepo.findPlannedOn(householdId, changes.day, tx))
      : ({ kind: "unchanged" } as const);
    const newCook = changes.cookId !== undefined && changes.cookId !== current.cookId;

    if (move.kind === "move" && changes.day) {
      const other = move.swapWith;
      if (other) await mealsRepo.deletePlannedMeal({ householdId, plannedMealId: other.id }, tx);
      await mealsRepo.updatePlannedMeal(ref, { day: changes.day }, tx);
      if (other) {
        await mealsRepo.insertPlannedMeal({ ...other, householdId, day: move.from }, tx);
      }
    }
    if (newCook) await mealsRepo.updatePlannedMeal(ref, { cookId: changes.cookId }, tx);
    if (move.kind === "move" || newCook) scope.changed();

    const record = await mealsRepo.findPlannedMeal(ref, tx);
    if (!record) throw plannedMealNotFound();
    return record;
  });
}

export async function deletePlannedMeal(userId: string, plannedMealId: string): Promise<void> {
  annotate("meals", { planned_meal_id: plannedMealId });
  await writeMeals(userId, async (scope) => {
    const ref = { householdId: scope.householdId, plannedMealId };
    if (await mealsRepo.deletePlannedMeal(ref, scope.tx)) scope.changed();
  });
}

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

async function mealFor(
  householdId: string,
  meal: PlanMealInput["meal"],
  tx: householdsService.HouseholdScope["tx"],
): Promise<string> {
  const nameKey = mealKey(meal.name);
  const byId = await mealsRepo.findMeal({ householdId, mealId: meal.id }, tx);
  const byName = byId ? null : await mealsRepo.findMealByKey(householdId, nameKey, tx);
  const pick = pickMeal({ byId: byId && onFile(byId), byName: byName && onFile(byName) });
  if (pick.kind === "known") {
    if (pick.remember) {
      await mealsRepo.updateMeal({ householdId, mealId: pick.meal.id }, { forgottenAt: null }, tx);
    }
    return pick.meal.id;
  }
  if ((await mealsRepo.countMeals(householdId, tx)) >= MAX_MEALS) throw mealLimitReached();
  if (await mealsRepo.insertMeal({ id: meal.id, householdId, name: meal.name, nameKey }, tx)) {
    return meal.id;
  }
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

function onFile(record: mealsRepo.MealRecord): MealOnFile {
  return { id: record.id, name: record.name, forgotten: record.forgottenAt !== null };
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
