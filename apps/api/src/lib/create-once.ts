// Creating a row with an id the app chose, so an offline change or a retry makes one row. Holds the
// order two rules in CODING_STANDARDS.md need: a retry still works at the ceiling, and an id the
// client sends proves it's the caller's before anything is answered with it. Each feature supplies
// its own steps; this knows no feature.
import type { AppError } from "./errors.ts";

/** The steps a create with the app's own id is made of, for one feature */
export type CreateOnceSteps<Row> = {
  /** The row with this id that the caller may see (their household's or their own), if any */
  find: () => Promise<Row | null | undefined>;
  /** What only a new row must pass (the ceiling, validation); throws its AppError. Not run for a retry */
  check?: () => Promise<void>;
  /** Inserts with ON CONFLICT DO NOTHING on the id; true when this call inserted */
  insert: () => Promise<boolean>;
  /** The 409 for an id that belongs to someone else */
  taken: () => AppError;
  /** The error when the row was inserted but is gone by the read-back (only possible outside a transaction) */
  gone?: () => AppError;
};

/**
 * Makes a row with an id the client chose, once. A retry answers with the row as it is, even at the
 * ceiling; a retry that raced its twin answers the same; an id that isn't the caller's is taken.
 */
export async function createOnce<Row>(
  steps: CreateOnceSteps<Row>,
): Promise<{ row: Row; created: boolean }> {
  // A retry of a create that already got in answers with that row, whatever has changed since
  const existing = await steps.find();
  if (existing) return { row: existing, created: false };

  await steps.check?.();
  const inserted = await steps.insert();

  // Not inserted: a retry that raced its twin (the row is there now), or someone else's id
  const row = await steps.find();
  if (row) return { row, created: inserted };
  if (!inserted) throw steps.taken();
  throw steps.gone?.() ?? new Error("A row this call inserted is gone by the read-back");
}
