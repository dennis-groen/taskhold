// Runs a job over many things whose data can be read together: a batch's reads take the same few
// queries however many are in it, and each one is then handled on its own.

/** Small enough that what was read is still fresh when the last of the batch is handled */
const BATCH_SIZE = 20;

/**
 * Reads what each batch of `items` needs with `read`, then hands every item to `handle`, one after
 * another. One item's trouble never stops the others: a throw from `handle` goes to `failed`, and
 * when a batch can't be read together its items are read one at a time, so only those that can't
 * be read fail.
 */
export async function inBatches<Item, Data>(
  items: readonly Item[],
  work: {
    read: (batch: readonly Item[]) => Promise<Data>;
    handle: (item: Item, data: Data) => Promise<void>;
    failed: (item: Item, err: unknown) => void;
  },
  size = BATCH_SIZE,
): Promise<void> {
  for (let at = 0; at < items.length; at += size) {
    const batch = items.slice(at, at + size);
    let data: Data;
    try {
      data = await work.read(batch);
    } catch (err) {
      const [only] = batch;
      if (batch.length === 1 && only !== undefined) work.failed(only, err);
      else await inBatches(batch, work, 1);
      continue;
    }
    for (const item of batch) {
      try {
        await work.handle(item, data);
      } catch (err) {
        work.failed(item, err);
      }
    }
  }
}
