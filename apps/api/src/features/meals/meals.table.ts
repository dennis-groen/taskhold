import { index, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";

import { instant, now, plainDate } from "../../db/columns.ts";
import { user } from "../auth/auth.table.ts";
import { household } from "../households/households.table.ts";

// A dish a household eats, kept once and planned by reference: changing its ingredients changes
// them for every day it's planned (docs/adr/0006-a-meal-is-kept-once.md). Nothing deletes one
// outright except deleting the household; forgetting only takes it out of Cook again.
export const meal = pgTable(
  "meal",
  {
    // Clients may pick the id, so a meal made offline keeps it once saved
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    householdId: text("household_id")
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // The name folded by mealKey (meal-name.ts): one meal per name, case and accents aside
    nameKey: text("name_key").notNull(),
    // One plain line each, written the way it would go on a shopping list
    ingredients: text("ingredients").array().default([]).notNull(),
    // A short note or a link to a recipe
    note: text("note"),
    // Set while it's out of Cook again; planning it again clears it
    forgottenAt: instant("forgotten_at"),
    createdAt: instant("created_at").default(now).notNull(),
    updatedAt: instant("updated_at")
      .default(now)
      .$onUpdate(() => Temporal.Now.instant())
      .notNull(),
  },
  (table) => [uniqueIndex("meal_householdId_nameKey_idx").on(table.householdId, table.nameKey)],
);

// A meal put on a day's lunch. Each day has at most one. Days are plain dates: "today" is
// whatever day it is for the person looking, and a planned meal counts as cooked once its day
// has passed.
export const plannedMeal = pgTable(
  "planned_meal",
  {
    // Clients pick the id, so a retried plan makes one planned meal and Undo of a clear puts the
    // same one back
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
    // Who makes it, if anyone is named. Only while they're a member who joined before cookSetAt:
    // someone who leaves isn't the cook any more, even if they join again later.
    cookId: text("cook_id").references(() => user.id, { onDelete: "set null" }),
    // When the cook was named, set along with cookId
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
  ],
);
