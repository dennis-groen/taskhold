import { sql } from "drizzle-orm";
import { customType } from "drizzle-orm/pg-core";

export const instant = customType<{ data: Temporal.Instant; driverData: string }>({
  dataType: () => "timestamp",
  toDriver: (value) => value.toString(),
  fromDriver: (value) => Temporal.Instant.from(`${value.replace(" ", "T")}Z`),
});

export const plainDate = customType<{ data: Temporal.PlainDate; driverData: string }>({
  dataType: () => "date",
  toDriver: (value) => value.toString(),
  fromDriver: (value) => Temporal.PlainDate.from(value),
});

export const plainTime = customType<{ data: Temporal.PlainTime; driverData: string }>({
  dataType: () => "time",
  toDriver: (value) => value.toString(),
  fromDriver: (value) => Temporal.PlainTime.from(value),
});

export const now = sql`now()`;
