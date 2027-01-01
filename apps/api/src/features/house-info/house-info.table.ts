import { boolean, index, pgTable, text } from "drizzle-orm/pg-core";

import { instant, now } from "../../db/columns.ts";
import { user } from "../auth/auth.table.ts";
import { household } from "../households/households.table.ts";

export const houseInfoEntry = pgTable(
  "house_info_entry",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    householdId: text("household_id")
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    sealedFields: text("sealed_fields").notNull(),
    sensitive: boolean("sensitive").default(false).notNull(),
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: instant("created_at").default(now).notNull(),
    updatedAt: instant("updated_at")
      .default(now)
      .$onUpdate(() => Temporal.Now.instant())
      .notNull(),
  },
  (table) => [
    index("house_info_entry_householdId_idx").on(table.householdId),
    index("house_info_entry_updatedBy_idx").on(table.updatedBy),
  ],
);
