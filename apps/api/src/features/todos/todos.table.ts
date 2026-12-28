import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, text } from "drizzle-orm/pg-core";

import { instant, now, plainDate } from "../../db/columns.ts";
import { user } from "../auth/auth.table.ts";
import { repeatChecks, repeatColumns } from "../chores/chores.table.ts";

// Private to-dos belong to a person, not a household: only they can see them, and they keep them
// when they leave or switch households
export const todo = pgTable(
  "todo",
  {
    // Clients may pick the id, so a to-do added optimistically keeps it once saved
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    notes: text("notes"),
    // How it repeats, by the same rules as a chore
    ...repeatColumns,
    // When it's (next) due. One that repeats always has a date.
    dueOn: plainDate("due_on"),
    // Null while it still needs doing. One that repeats never is: a tick moves its due date on.
    doneAt: instant("done_at"),
    // Repeating only: the day it was last ticked off, where the person was
    lastDoneOn: plainDate("last_done_on"),
    // Repeating only: its latest tick or skip, with what it changed, so it can be taken back. All
    // null when there's none, or it was taken back. There's no history: only this one is kept.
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
