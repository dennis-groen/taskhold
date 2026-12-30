import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, text } from "drizzle-orm/pg-core";

import { instant, now, plainDate } from "../../db/columns.ts";
import { user } from "../auth/auth.table.ts";
import { repeatChecks, repeatColumns } from "../chores/chores.table.ts";

export const todo = pgTable(
  "todo",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    notes: text("notes"),
    ...repeatColumns,
    dueOn: plainDate("due_on"),
    doneAt: instant("done_at"),
    lastDoneOn: plainDate("last_done_on"),
    movedOn: plainDate("moved_on"),
    movedAt: instant("moved_at"),
    movedBySkip: boolean("moved_by_skip"),
    movedFromDueOn: plainDate("moved_from_due_on"),
    movedFromDoneOn: plainDate("moved_from_done_on"),
    createdAt: instant("created_at").default(now).notNull(),
    updatedAt: instant("updated_at")
      .default(now)
      .$onUpdate(() => Temporal.Now.instant())
      .notNull(),
  },
  (table) => [
    index("todo_userId_idx").on(table.userId),
    ...repeatChecks("todo", table),
    check(
      "todo_repeat_done_check",
      sql`case when ${table.repeatEvery} is null then ${table.lastDoneOn} is null and ${table.movedOn} is null else ${table.doneAt} is null end`,
    ),
    check(
      "todo_moved_check",
      sql`num_nulls(${table.movedOn}, ${table.movedAt}, ${table.movedBySkip}, ${table.movedFromDueOn}) in (0, 4)`,
    ),
  ],
);
