import { describe, expect, it } from "vitest";

import { inBatches } from "./in-batches.ts";

/** Runs numbers through inBatches, noting what was read together, handled and failed */
async function run(items: number[], { unreadable = -1, unhandled = -1 } = {}) {
  const reads: number[][] = [];
  const handled: number[] = [];
  const failed: number[] = [];
  await inBatches(
    items,
    {
      read: async (batch) => {
        reads.push([...batch]);
        if (batch.includes(unreadable)) throw new Error("Can't read");
        return new Set(batch);
      },
      handle: async (item, data) => {
        if (!data.has(item) || item === unhandled) throw new Error("Can't handle");
        handled.push(item);
      },
      failed: (item) => failed.push(item),
    },
    2,
  );
  return { reads, handled, failed };
}

describe("working in batches", () => {
  it("reads each batch once and handles everything in order", async () => {
    expect(await run([1, 2, 3])).toEqual({ reads: [[1, 2], [3]], handled: [1, 2, 3], failed: [] });
  });

  it("carries on after one that can't be handled", async () => {
    expect(await run([1, 2, 3], { unhandled: 1 })).toMatchObject({ handled: [2, 3], failed: [1] });
  });

  it("fails only the one that can't be read, not its batch", async () => {
    expect(await run([1, 2, 3], { unreadable: 1 })).toEqual({
      reads: [[1, 2], [1], [2], [3]],
      handled: [2, 3],
      failed: [1],
    });
  });
});
