import { createSelectSchema } from "drizzle-orm/zod";
import { z } from "zod";

import { plainDateInputSchema, plainDateSchema } from "../../db/zod.ts";
import { user } from "../auth/auth.table.ts";
import { meal, plannedMeal } from "./meals.table.ts";

export const MAX_INGREDIENTS = 40;
const MAX_INGREDIENT_LENGTH = 100;

const mealName = z
  .string()
  .trim()
  .min(1, "Write what you're eating.")
  .max(60, "Keep it under 60 characters.");

const ingredients = z
  .array(z.string())
  .transform((lines) => lines.map((line) => line.trim()).filter(Boolean))
  .pipe(
    z
      .array(z.string().max(MAX_INGREDIENT_LENGTH, "Keep each ingredient under 100 characters."))
      .max(MAX_INGREDIENTS, `Keep it to ${MAX_INGREDIENTS} ingredients.`),
  );

const note = z
  .string()
  .trim()
  .max(500, "Keep the note under 500 characters.")
  .transform((value) => value || null);

const cookId = z.string().min(1).max(64).nullable();

export const mealParam = z.object({ mealId: z.string().min(1).max(64) });
export const plannedMealParam = z.object({ plannedMealId: z.string().min(1).max(64) });

export const planMealBody = z.object({
  id: z.uuid(),
  day: plainDateInputSchema,
  meal: z.object({ id: z.uuid(), name: mealName }),
  cookId: cookId.optional(),
  replaces: z.uuid().nullable().optional(),
});

export const updatePlannedMealBody = z
  .object({ day: plainDateInputSchema.optional(), cookId: cookId.optional() })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: "Nothing to change.",
  });

export const updateMealBody = z
  .object({
    name: mealName.optional(),
    ingredients: ingredients.optional(),
    note: note.nullable().optional(),
    forgotten: z.boolean().optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: "Nothing to change.",
  });

export type PlanMealInput = z.output<typeof planMealBody>;
export type UpdatePlannedMealInput = z.output<typeof updatePlannedMealBody>;
export type UpdateMealInput = z.output<typeof updateMealBody>;

const mealColumns = createSelectSchema(meal);
const plannedMealColumns = createSelectSchema(plannedMeal, {
  day: (schema) => schema.pipe(plainDateSchema),
});
const cookSchema = createSelectSchema(user).pick({ id: true, name: true, image: true });

export const mealSchema = mealColumns
  .pick({ id: true, name: true, ingredients: true, note: true })
  .extend({ forgotten: z.boolean() });

export const plannedMealSchema = plannedMealColumns
  .pick({ id: true, mealId: true, day: true })
  .extend({ cook: cookSchema.nullable() });

export type Meal = z.infer<typeof mealSchema>;
export type PlannedMeal = z.infer<typeof plannedMealSchema>;
export type Cook = z.infer<typeof cookSchema>;
