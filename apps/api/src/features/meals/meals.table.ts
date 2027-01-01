import { index, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";

import { instant, now, plainDate } from "../../db/columns.ts";
import { user } from "../auth/auth.table.ts";
import { household } from "../households/households.table.ts";

export const meal = pgTable(
  "meal",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    householdId: text("household_id")
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    nameKey: text("name_key").notNull(),
    ingredients: text("ingredients").array().default([]).notNull(),
    note: text("note"),
    forgottenAt: instant("forgotten_at"),
    createdAt: instant("created_at").default(now).notNull(),
    updatedAt: instant("updated_at")
      .default(now)
      .$onUpdate(() => Temporal.Now.instant())
      .notNull(),
  },
  (table) => [uniqueIndex("meal_householdId_nameKey_idx").on(table.householdId, table.nameKey)],
);

export const plannedMeal = pgTable(
  "planned_meal",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    householdId: text("household_id")
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    mealId: text("meal_id")
      .notNull()
      .references(() => meal.id, { onDelete: "cascade" }),
    day: plainDate("day").notNull(),
    cookId: text("cook_id").references(() => user.id, { onDelete: "set null" }),
    cookSetAt: instant("cook_set_at"),
    createdAt: instant("created_at").default(now).notNull(),
    updatedAt: instant("updated_at")
      .default(now)
      .$onUpdate(() => Temporal.Now.instant())
      .notNull(),
  },
  (table) => [
    uniqueIndex("planned_meal_householdId_day_idx").on(table.householdId, table.day),
    index("planned_meal_mealId_idx").on(table.mealId),
    index("planned_meal_cookId_idx").on(table.cookId),
  ],
);
