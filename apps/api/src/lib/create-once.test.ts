import { describe, expect, it } from "vitest";

import { createOnce, type CreateOnceSteps } from "./create-once.ts";
import { AppError } from "./errors.ts";

type Row = { id: string; name: string };

const taken = () => new AppError("conflict", "THING_ID_TAKEN", "That id is taken");
const gone = () => new AppError("not_found", "THING_NOT_FOUND", "That thing is gone");

/**
 * In-memory steps for one id: `rows` is what the caller can see, `elsewhere` holds ids that belong
 * to someone else. `log` records which steps ran.
 */
function fakeSteps(
  setup: {
    rows?: Map<string, Row>;
    elsewhere?: Set<string>;
    check?: () => Promise<void>;
    /** Runs instead of the insert, for races and rows that vanish */
    insert?: () => Promise<boolean>;
  } = {},
) {
  const row: Row = { id: "a", name: "Milk" };
  const rows = setup.rows ?? new Map<string, Row>();
  const elsewhere = setup.elsewhere ?? new Set<string>();
  const log: string[] = [];
  const steps: CreateOnceSteps<Row> = {
    find: async () => {
      log.push("find");
      return rows.get(row.id) ?? null;
    },
    check: async () => {
      log.push("check");
      await setup.check?.();
    },
    insert: async () => {
      log.push("insert");
      if (setup.insert) return setup.insert();
      if (rows.has(row.id) || elsewhere.has(row.id)) return false;
      rows.set(row.id, row);
      return true;
    },
    taken,
    gone,
  };
  return { steps, rows, log, row };
}

describe("createOnce", () => {
  it("answers a retry that raced its twin with the twin's row, as not created", async () => {
    const twin = { id: "a", name: "Milk" };
    const rows = new Map<string, Row>();
    const { steps } = fakeSteps({
      rows,
      // The twin's insert lands between this call's look and its insert
      insert: async () => {
        rows.set("a", twin);
        return false;
      },
    });

    await expect(createOnce(steps)).resolves.toEqual({ row: twin, created: false });
  });
});
