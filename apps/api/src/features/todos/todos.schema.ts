import { createInsertSchema, createSelectSchema, createUpdateSchema } from "drizzle-orm/zod";
import { z } from "zod";

import { instantSchema, plainDateInputSchema, plainDateSchema } from "../../db/zod.ts";
import {
  completeChoreBody,
  notesField,
  repeatInputSchema,
  repeatRuleSchema,
} from "../chores/chores.schema.ts";
import { todo } from "./todos.table.ts";

const todoName = (schema: z.ZodString) =>
  schema.trim().min(1, "Write what you need to do.").max(100, "Keep it under 100 characters.");

const todoFields = {
  id: (schema: z.ZodString) => schema.pipe(z.uuid()),
  name: todoName,
  notes: notesField,
  dueOn: () => plainDateInputSchema,
};

export const todoParam = z.object({
  todoId: z.string().min(1).max(64),
});

export const createTodoBody = createInsertSchema(todo, todoFields)
  .pick({
    id: true,
    name: true,
    notes: true,
    dueOn: true,
  })
  .partial({ id: true, notes: true, dueOn: true })
  .extend({ repeat: repeatInputSchema.optional() });

export const updateTodoBody = z
  .object(createUpdateSchema(todo, todoFields).pick({ name: true, notes: true, dueOn: true }).shape)
  .extend({
    repeat: repeatInputSchema.optional(),
    done: z.boolean().optional(),
    ifDueOn: plainDateInputSchema.optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: "Nothing to change.",
  });

export const moveTodoBody = completeChoreBody.pick({ today: true });

export const moveToChoresBody = z.object({
  sharedNotes: z.string().trim().min(1).max(1000).optional(),
});

export const undoMoveBody = z.object({ on: plainDateInputSchema, skipped: z.boolean() });

export type MoveToChoresInput = z.output<typeof moveToChoresBody>;
export type UndoMoveInput = z.output<typeof undoMoveBody>;

export type CreateTodoInput = z.output<typeof createTodoBody>;
export type UpdateTodoInput = z.output<typeof updateTodoBody>;

const todoColumns = createSelectSchema(todo, {
  dueOn: (schema) => schema.pipe(plainDateSchema),
  doneAt: (schema) => schema.pipe(instantSchema),
  lastDoneOn: (schema) => schema.pipe(plainDateSchema),
  createdAt: (schema) => schema.pipe(instantSchema),
});

export const todoSchema = todoColumns
  .pick({
    id: true,
    name: true,
    notes: true,
    dueOn: true,
    doneAt: true,
    lastDoneOn: true,
    createdAt: true,
  })
  .extend({
    done: z.boolean(),
    repeat: repeatRuleSchema,
    lastMove: z
      .object({
        on: plainDateSchema,
        at: instantSchema,
        skipped: z.boolean(),
        dueOn: plainDateSchema,
        lastDoneOn: plainDateSchema.nullable(),
      })
      .nullable(),
  });

export type Todo = z.infer<typeof todoSchema>;
