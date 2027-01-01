import type { AppError } from "./errors.ts";

export type CreateOnceSteps<Row> = {
  hold: () => Promise<void>;
  find: () => Promise<Row | null | undefined>;
  check?: () => Promise<void>;
  insert: () => Promise<boolean>;
  taken: () => AppError;
  gone?: () => AppError;
};

export async function createOnce<Row>(
  steps: CreateOnceSteps<Row>,
): Promise<{ row: Row; created: boolean }> {
  await steps.hold();
  const existing = await steps.find();
  if (existing) return { row: existing, created: false };

  await steps.check?.();
  const inserted = await steps.insert();

  const row = await steps.find();
  if (row) return { row, created: inserted };
  if (!inserted) throw steps.taken();
  throw steps.gone?.() ?? new Error("A row this call inserted is gone by the read-back");
}
