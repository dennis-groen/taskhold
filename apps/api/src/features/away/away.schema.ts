import { z } from "zod";

import { plainDateInputSchema } from "../../db/zod.ts";
import { MAX_TRIP_DAYS } from "./trip-days.ts";

export type Trip = {
  id: string;
  firstDay: Temporal.PlainDate;
  lastDay: Temporal.PlainDate;
  memberIds: string[];
};

const memberIdsSchema = z
  .array(z.string().min(1).max(64))
  .min(1, "Pick who's away.")
  .max(50)
  .transform((ids) => [...new Set(ids)]);

const inOrder = (days: { firstDay?: Temporal.PlainDate; lastDay?: Temporal.PlainDate }) =>
  !days.firstDay || !days.lastDay || Temporal.PlainDate.compare(days.firstDay, days.lastDay) <= 0;

const notTooLong = (days: { firstDay?: Temporal.PlainDate; lastDay?: Temporal.PlainDate }) =>
  !days.firstDay || !days.lastDay || days.firstDay.until(days.lastDay).days < MAX_TRIP_DAYS;

const dayChecks = <
  T extends z.ZodType<{ firstDay?: Temporal.PlainDate; lastDay?: Temporal.PlainDate }>,
>(
  schema: T,
) =>
  schema
    .refine(inOrder, { message: "The last day away can't be before the first.", path: ["lastDay"] })
    .refine(notTooLong, { message: "Time away can last a year at most.", path: ["lastDay"] });

export const createTripBody = dayChecks(
  z.object({
    id: z.uuid().optional(),
    firstDay: plainDateInputSchema,
    lastDay: plainDateInputSchema,
    memberIds: memberIdsSchema,
  }),
);

export const updateTripBody = dayChecks(
  z
    .object({
      firstDay: plainDateInputSchema.optional(),
      lastDay: plainDateInputSchema.optional(),
      memberIds: memberIdsSchema.optional(),
    })
    .refine((body) => Object.values(body).some((value) => value !== undefined), {
      message: "Nothing to change.",
    }),
);

export const endTripBody = z.object({
  today: plainDateInputSchema,
  ownTripId: z.uuid().optional(),
});

export const rejoinTripBody = z.object({ ownTripId: z.uuid() });

export const tripParam = z.object({
  tripId: z.string().min(1).max(64),
});

export type CreateTripInput = z.output<typeof createTripBody>;
export type UpdateTripInput = z.output<typeof updateTripBody>;
