// The feature's contract: request input and the shapes returned to clients, as zod schemas
// and their inferred types. Response shapes are inferred from the Drizzle table columns.
import { createInsertSchema, createSelectSchema, createUpdateSchema } from "drizzle-orm/zod";
import { z } from "zod";

import { instantSchema, plainDateInputSchema, plainDateSchema } from "../../db/zod.ts";
import { user } from "../auth/auth.table.ts";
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
  // Optional: apps from before fixed repeats send none (chores.service.ts reads that as rolling,
  // and won't let it overwrite a fixed rule those apps can't show)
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
  /** ISO weekdays, 1 for Monday to 7 for Sunday */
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
  /** One day of the month, 1 to 28, or -1 for the last day (see chore-schedule.ts) */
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
  /** The first to fourth of its weekday in the month, or -1 for the last */
  week: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(-1)]),
  /** ISO weekday, 1 for Monday to 7 for Sunday */
  weekday: z.int().min(1).max(7),
});

/**
 * A repeat rule as callers send it. A fixed rule's anchor isn't sent: it's the due date the rule
 * is set with, which must be one of its fixed days.
 */
export const repeatInputSchema = z
  .union([rollingRepeatSchema, fixedWeeklySchema, fixedMonthlySchema, monthlyWeekdaySchema])
  .nullable();

const anchor = { anchor: plainDateSchema };

/** A repeat rule as the API answers with it */
export const repeatRuleSchema = z
  .union([
    rollingRepeatSchema,
    fixedWeeklySchema.extend(anchor),
    fixedMonthlySchema.extend(anchor),
    monthlyWeekdaySchema.extend(anchor),
  ])
  .nullable();

/**
 * The rules an app from before monthly weekdays and every few months knows (repeat-columns.ts:
 * olderRepeat). Rolling and fixed both carry `every` and `unit`, so an app from before fixed
 * repeats still shows a fixed chore as repeating.
 */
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
  .pick({ id: true, name: true, dueOn: true, assignee: true })
  .extend({
    /** For older apps, which read only this one: a stand-in when they don't know the rule */
    repeat: repeatSchema,
    /** The rule itself */
    repeatRule: repeatRuleSchema,
    lastCompletion: choreCompletionSchema.nullable(),
    done: z.boolean(),
    /**
     * Whether time away holds it (chore-schedule.ts: heldDueOn). `dueOn` is then the day it comes
     * back, which is all an app from before time away shows.
     */
    held: z.boolean(),
    /**
     * While it's held, the first day of the time away holding it, so an app can tell whether a
     * next due date would be held too (chore-schedule.ts: Held). Null otherwise.
     */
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
  schema.trim().min(1, "Give the chore a name.").max(60, "Keep the name under 60 characters.");

const choreFields = {
  id: (schema: z.ZodString) => schema.pipe(z.uuid()),
  name: choreName,
  dueOn: () => plainDateInputSchema,
  assigneeId: (schema: z.ZodString) => schema.min(1).max(64),
};

export const choreParam = z.object({
  choreId: z.string().min(1).max(64),
});

export const createChoreBody = createInsertSchema(chore, choreFields)
  // The id is optional: the app may choose it, so a chore it adds keeps its identity
  .pick({ id: true, name: true, dueOn: true, assigneeId: true })
  // Inserts make nullable columns optional; this API requires callers to send explicit values.
  .required()
  .partial({ id: true })
  .extend({ repeat: repeatInputSchema });

export const updateChoreBody = z
  .object(
    createUpdateSchema(chore, choreFields).pick({ name: true, dueOn: true, assigneeId: true })
      .shape,
  )
  .extend({
    repeat: repeatInputSchema.optional(),
    /**
     * Only change it while this is its due date, and `ifLastOn` the day of its newest tick or skip.
     * Putting it off and its Undo send both, as one that waited offline would otherwise pull a chore
     * a housemate did meanwhile back. Older apps send neither.
     */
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
  /** What day it is where the person is */
  today: plainDateInputSchema,
  /** The app's own id for the history entry this makes, so Undo can name it. Older apps send none. */
  entryId: z.uuid().optional(),
  /**
   * The day of the newest tick or skip the app showed, null for none, so one a housemate made the
   * same day isn't moved on from twice. Older apps don't say.
   */
  lastOn: plainDateInputSchema.nullable().optional(),
});

/** Skipping says what day it is too: an overdue chore's next date counts on from today */
export const skipChoreBody = completeChoreBody;

/**
 * Taking back a tick or skip: which history entry is meant, so a housemate's later one stays. Older
 * apps send no body, which takes back the newest.
 */
export const undoChoreBody = z.object({ entryId: z.string().min(1).max(64).optional() });

export type MoveOnInput = z.output<typeof completeChoreBody>;
export type CreateChoreInput = z.output<typeof createChoreBody>;
export type UpdateChoreInput = z.output<typeof updateChoreBody>;
