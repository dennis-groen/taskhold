const BATCH_SIZE = 20;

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
