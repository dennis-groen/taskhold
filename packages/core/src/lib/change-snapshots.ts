import { QueryClient, hashKey, type DataTag, type QueryKey } from "@tanstack/react-query";

export type Snapshot = { queryKey: QueryKey; before?: unknown };

export type ChangeContext = { snapshots?: Snapshot[]; serverFailures?: number };

export type Screen = {
  update: <Data>(
    queryKey: DataTag<QueryKey, Data, Error>,
    change: (data: Data | undefined) => Data | undefined,
  ) => Data | undefined;
};

export function recordingScreen(queryClient: QueryClient): {
  screen: Screen;
  snapshots: Snapshot[];
} {
  const snapshots: Snapshot[] = [];
  return {
    snapshots,
    screen: {
      update: (queryKey, change) => {
        void queryClient.cancelQueries({ queryKey });
        const before = queryClient.getQueryData(queryKey);
        const after = change(before);
        if (after === before) return after;
        snapshots.push({ queryKey, before });
        put(queryClient, queryKey, after);
        return after;
      },
    },
  };
}

export type LaterChange = { context: unknown; show: (screen: Screen) => void };

export function takeOffScreen(
  queryClient: QueryClient,
  failed: readonly Snapshot[],
  later: readonly LaterChange[],
): void {
  const restored = new Map(failed.map(({ queryKey }) => [hashKey(queryKey), queryKey]));
  const isRestored = (queryKey: QueryKey) => restored.has(hashKey(queryKey));
  const rebuilt = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  for (const { queryKey, before } of failed) put(rebuilt, queryKey, before);

  for (const { context, show } of later) {
    const { screen, snapshots } = recordingScreen(rebuilt);
    show({
      update: (queryKey, change) =>
        isRestored(queryKey) ? screen.update(queryKey, change) : queryClient.getQueryData(queryKey),
    });
    if (isContext(context) && (context.snapshots || snapshots.length > 0)) {
      const untouched = context.snapshots?.filter(({ queryKey }) => !isRestored(queryKey)) ?? [];
      context.snapshots = [...untouched, ...snapshots];
    }
  }

  for (const queryKey of restored.values()) {
    put(queryClient, queryKey, rebuilt.getQueryData(queryKey));
  }
}

export function isContext(context: unknown): context is ChangeContext {
  return typeof context === "object" && context !== null;
}

function put(queryClient: QueryClient, queryKey: QueryKey, data: unknown): void {
  if (data === undefined) queryClient.removeQueries({ queryKey, exact: true });
  else queryClient.setQueryData(queryKey, data);
}
