import { createInsertSchema, createSelectSchema, createUpdateSchema } from "drizzle-orm/zod";
import { z } from "zod";

import { instantSchema, plainDateInputSchema, plainDateSchema } from "../../db/zod.ts";
import { user } from "../auth/auth.table.ts";
import { CHORE_NAME_LENGTH } from "./chore-from-todo.ts";
import { chore, choreCompletion } from "./chores.table.ts";

const choreColumns = createSelectSchema(chore, {
  dueOn: (schema) => schema.pipe(plainDateSchema),
  repeatAnchor: (schema) => schema.pipe(plainDateSchema),
  createdAt: (schema) => schema.pipe(instantSchema),
});

const completionColumns = createSelectSchema(choreCompletion, {
  completedOn: (schema) => schema.pipe(plainDateSchema),
  previousDueOn: (schema) => schema.pipe(plainDateSchema),
  nextDueOn: (schema) => schema.pipe(plainDateSchema),
  createdAt: (schema) => schema.pipe(instantSchema),
});

const userColumns = createSelectSchema(user);
const userSummarySchema = userColumns.pick({ id: true, name: true });
const assigneeSchema = userColumns.pick({ id: true, name: true, image: true });

const rollingRepeatSchema = z.object({
  kind: z.literal("rolling").optional(),
  every: choreColumns.shape.repeatEvery
    .unwrap()
    .min(1, "Repeat at least every 1 day.")
    .max(365, "Repeat at most every 365 days or weeks."),
  unit: z.enum(["day", "week"]),
});

const fixedWeeklySchema = z.object({
  kind: z.literal("fixed"),
  unit: z.literal("week"),
  every: z.int().min(1, "Repeat at least every week.").max(52, "Repeat at most every 52 weeks."),
  days: z
    .array(z.int().min(1).max(7))
    .min(1, "Pick at least one day.")
    .max(7)
    .transform((days) => [...new Set(days)].toSorted((a, b) => a - b)),
});

const everyMonths = z
  .int()
  .min(1, "Repeat at least every month.")
  .max(12, "Repeat at most every 12 months.");

const fixedMonthlySchema = z.object({
  kind: z.literal("fixed"),
  unit: z.literal("month"),
  every: everyMonths,
  days: z.tuple([
    z
      .int()
      .min(-1)
      .max(28)
      .refine((day) => day !== 0, "Pick a day of the month."),
  ]),
});

const monthlyWeekdaySchema = z.object({
  kind: z.literal("fixed"),
  unit: z.literal("month"),
  every: everyMonths,
  week: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(-1)]),
  weekday: z.int().min(1).max(7),
});

export const repeatInputSchema = z
  .union([rollingRepeatSchema, fixedWeeklySchema, fixedMonthlySchema, monthlyWeekdaySchema])
  .nullable();

const anchor = { anchor: plainDateSchema };

export const repeatRuleSchema = z
  .union([
    rollingRepeatSchema,
    fixedWeeklySchema.extend(anchor),
    fixedMonthlySchema.extend(anchor),
    monthlyWeekdaySchema.extend(anchor),
  ])
  .nullable();

export const repeatSchema = z
  .union([
    rollingRepeatSchema,
    fixedWeeklySchema.extend(anchor),
    fixedMonthlySchema.extend({ ...anchor, every: z.literal(1) }),
  ])
  .nullable();

export const choreRecordSchema = choreColumns
  .pick({
    id: true,
    name: true,
    notes: true,
    repeatEvery: true,
    repeatUnit: true,
    repeatKind: true,
    repeatDays: true,
    repeatWeek: true,
    repeatAnchor: true,
    dueOn: true,
    createdAt: true,
  })
  .extend({ assignee: assigneeSchema.nullable() });

export const completionRecordSchema = completionColumns
  .pick({
    id: true,
    choreId: true,
    completedOn: true,
    previousDueOn: true,
    nextDueOn: true,
    skipped: true,
    createdAt: true,
  })
  .extend({ completedBy: userSummarySchema.nullable() });

export const choreCompletionSchema = completionRecordSchema.pick({
  id: true,
  completedOn: true,
  skipped: true,
  createdAt: true,
  completedBy: true,
});

export const choreSchema = choreRecordSchema
  .pick({ id: true, name: true, notes: true, dueOn: true, assignee: true })
  .extend({
    repeat: repeatSchema,
    repeatRule: repeatRuleSchema,
    lastCompletion: choreCompletionSchema.nullable(),
    done: z.boolean(),
    held: z.boolean(),
    heldFrom: plainDateSchema.nullable(),
  });

export const choreDetailSchema = choreSchema.extend({ history: z.array(choreCompletionSchema) });

export type Repeat = NonNullable<z.infer<typeof repeatRuleSchema>>;
export type OlderRepeat = NonNullable<z.infer<typeof repeatSchema>>;
export type RepeatInput = NonNullable<z.output<typeof repeatInputSchema>>;
export type ChoreRecord = z.infer<typeof choreRecordSchema>;
export type CompletionRecord = z.infer<typeof completionRecordSchema>;
export type ChoreCompletion = z.infer<typeof choreCompletionSchema>;
export type Chore = z.infer<typeof choreSchema>;
export type ChoreDetail = z.infer<typeof choreDetailSchema>;

const choreName = (schema: z.ZodString) =>
  schema
    .trim()
    .min(1, "Give the chore a name.")
    .max(CHORE_NAME_LENGTH, `Keep the name under ${CHORE_NAME_LENGTH} characters.`);

export const notesField = (schema: z.ZodString) =>
  schema
    .trim()
    .max(1000, "Keep notes under 1000 characters.")
    .transform((value) => value || null);

const choreFields = {
  id: (schema: z.ZodString) => schema.pipe(z.uuid()),
  name: choreName,
  notes: notesField,
  dueOn: () => plainDateInputSchema,
  assigneeId: (schema: z.ZodString) => schema.min(1).max(64),
};

export const choreParam = z.object({
  choreId: z.string().min(1).max(64),
});

export const createChoreBody = createInsertSchema(chore, choreFields)
  .pick({ id: true, name: true, notes: true, dueOn: true, assigneeId: true })
  .required()
  .partial({ id: true, notes: true })
  .extend({ repeat: repeatInputSchema });

export const updateChoreBody = z
  .object(
    createUpdateSchema(chore, choreFields).pick({
      name: true,
      notes: true,
      dueOn: true,
      assigneeId: true,
    }).shape,
  )
  .extend({
    repeat: repeatInputSchema.optional(),
    ifDueOn: plainDateInputSchema.optional(),
    ifLastOn: plainDateInputSchema.nullable().optional(),
  })
  .refine(
    ({ ifDueOn: _ifDueOn, ifLastOn: _ifLastOn, ...changes }) =>
      Object.values(changes).some((value) => value !== undefined),
    { message: "Nothing to change." },
  )
  .refine(({ ifDueOn, ifLastOn }) => ifLastOn === undefined || ifDueOn !== undefined, {
    message: "Say which due date it had too.",
    path: ["ifDueOn"],
  });

export const completeChoreBody = z.object({
  today: plainDateInputSchema,
  entryId: z.uuid().optional(),
  lastOn: plainDateInputSchema.nullable().optional(),
});

export const skipChoreBody = completeChoreBody;

export const undoChoreBody = z.object({ entryId: z.string().min(1).max(64).optional() });

export type MoveOnInput = z.output<typeof completeChoreBody>;
export type CreateChoreInput = z.output<typeof createChoreBody>;
export type UpdateChoreInput = z.output<typeof updateChoreBody>;
