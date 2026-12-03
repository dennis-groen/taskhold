import { boolean, index, pgTable, text } from "drizzle-orm/pg-core";

import { instant, now } from "../../db/columns.ts";
import { user } from "../auth/auth.table.ts";
import { household } from "../households/households.table.ts";

// One fact in a household's House info. Its kind's fields are kept as JSON and checked against
// the kind's schema (house-info.schema.ts), so a new kind needs no migration. The JSON is stored
// sealed (lib/encryption.ts), since it holds Wi-Fi passwords and door codes: only
// house-info.repo.ts reads or writes it.
export const houseInfoEntry = pgTable(
  "house_info_entry",
  {
    // Clients may pick the id, so an entry added offline keeps it once saved
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    householdId: text("household_id")
      .notNull()
      .references(() => household.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    // The fields as JSON, sealed to this entry's household and id
    sealedFields: text("sealed_fields").notNull(),
    // Whether its secret line (a password, a code, a note's text) shows as dots until its eye is tapped
    sensitive: boolean("sensitive").default(false).notNull(),
    // Who changed it last; the entry stays when they delete their account
    updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: instant("created_at").default(now).notNull(),
    updatedAt: instant("updated_at")
      .default(now)
      .$onUpdate(() => Temporal.Now.instant())
      .notNull(),
  },
  (table) => [index("house_info_entry_householdId_idx").on(table.householdId)],
);
