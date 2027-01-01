const BATCH_SIZE = 20;
const AT_ONCE = 20;

export async function inBatches<Item, Data>(
  items: readonly Item[],
  work: {
    read: (batch: readonly Item[]) => Promise<Data>;
    handle: (item: Item, data: Data) => Promise<void>;
    failed: (item: Item, err: unknown) => void;
  },
  {
    size = BATCH_SIZE,
    atOnce = AT_ONCE,
    signal,
  }: { size?: number; atOnce?: number; signal?: AbortSignal | undefined } = {},
): Promise<void> {
  const going = new Set<Promise<void>>();

  const handleOne = async (item: Item, data: Data) => {
    try {
      await work.handle(item, data);
    } catch (err) {
      work.failed(item, err);
    }
  };

  const handleBatch = async (batch: readonly Item[]) => {
    let data: Data;
    try {
      data = await work.read(batch);
    } catch (err) {
      const [only] = batch;
      if (batch.length === 1 && only !== undefined) work.failed(only, err);
      else for (const item of batch) await handleBatch([item]);
      return;
    }
    for (const item of batch) {
      if (going.size >= atOnce) await Promise.race(going);
      if (signal?.aborted) return;
      const turn = handleOne(item, data).finally(() => going.delete(turn));
      going.add(turn);
    }
  };

  for (let at = 0; at < items.length; at += size) {
    if (signal?.aborted) break;
    await handleBatch(items.slice(at, at + size));
  }
  await Promise.all(going);
}
