import { AppError } from "../../lib/errors.ts";

export const mealNotFound = () =>
  new AppError("not_found", "MEAL_NOT_FOUND", "This meal doesn't exist anymore.");

export const plannedMealNotFound = () =>
  new AppError("not_found", "PLANNED_MEAL_NOT_FOUND", "Nothing is planned for that day anymore.");

export const mealIdTaken = () =>
  new AppError("conflict", "MEAL_ID_TAKEN", "Another meal already uses this id.");

export const mealNameTaken = (name: string) =>
  new AppError("conflict", "MEAL_NAME_TAKEN", `There's already a meal called ${name}.`);

export const mealLimitReached = () =>
  new AppError(
    "conflict",
    "MEAL_LIMIT_REACHED",
    "That's as many meals as a household can keep. Forget some first.",
  );

export const dayOutOfRange = () =>
  new AppError("bad_request", "DAY_OUT_OF_RANGE", "Plan lunches up to a year back or ahead.");

export const cookNotMember = () =>
  new AppError("bad_request", "COOK_NOT_MEMBER", "The cook has to be in this household.");

export const plannedMealIdTaken = () =>
  new AppError("conflict", "PLANNED_MEAL_ID_TAKEN", "Another planned meal already uses this id.");

export const dayTaken = (name: string) =>
  new AppError(
    "conflict",
    "DAY_TAKEN",
    `${name} is planned for that day now, so it was left as it is.`,
  );
