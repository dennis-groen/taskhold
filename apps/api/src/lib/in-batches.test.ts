import { describe, expect, it } from "vitest";

import { inBatches } from "./in-batches.ts";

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
    { size: 2 },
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

  it("handles several at once, and starts the next as soon as one is done", async () => {
    const { started, finish, done } = heldBack([1, 2, 3, 4], { size: 4, atOnce: 2 });
    await expect.poll(() => started).toEqual([1, 2]);
    finish(2);
    await expect.poll(() => started).toEqual([1, 2, 3]);
    finish(3);
    await expect.poll(() => started).toEqual([1, 2, 3, 4]);
    finish(1);
    finish(4);
    await done;
  });

  it("starts nothing more once it's told to stop, and waits for what's going", async () => {
    const stopping = new AbortController();
    const { started, finished, finish, done } = heldBack([1, 2, 3], {
      size: 2,
      atOnce: 1,
      signal: stopping.signal,
    });
    await expect.poll(() => started).toEqual([1]);
    stopping.abort();
    finish(1);
    await done;
    expect({ started, finished }).toEqual({ started: [1], finished: [1] });
  });
});

function heldBack(items: number[], options: Parameters<typeof inBatches>[2]) {
  const started: number[] = [];
  const finished: number[] = [];
  const finishers = new Map<number, () => void>();
  const done = inBatches(
    items,
    {
      read: async () => null,
      handle: async (item) => {
        started.push(item);
        await new Promise<void>((resolve) => finishers.set(item, resolve));
        finished.push(item);
      },
      failed: (_, err) => {
        throw err;
      },
    },
    options,
  );
  return { started, finished, done, finish: (item: number) => finishers.get(item)?.() };
}
