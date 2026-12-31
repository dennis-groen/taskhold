import {
  hashKey,
  useMutationState,
  useQueryClient,
  type DataTag,
  type QueryClient,
  type QueryKey,
  type QueryPersister,
} from "@tanstack/react-query";

import type { Topic } from "@taskhold/api/live-topics";

import { shouldSendAgain } from "./api.ts";
import {
  isContext,
  recordingScreen,
  takeOffScreen,
  type ChangeContext,
  type LaterChange,
  type Screen,
  type Snapshot,
} from "./change-snapshots.ts";
import { changeFailed, offerUndo } from "./feedback.ts";

export const AREAS = [
  "shopping",
  "chores",
  "todos",
  "house-info",
  "meals",
  "away",
] as const satisfies readonly Topic[];

export type Area = (typeof AREAS)[number];

export type ChangeMeta = { idempotent: boolean };

const DEFAULT_FAILURE = "Couldn't save that change. Check your connection and try again.";

const SEND_AGAIN_AFTER_MS = (attempt: number) => Math.min(1_000 * 2 ** attempt, 10_000);

type SecondaryUpdate<Vars, Data> = {
  readonly show: (screen: Screen, vars: Vars, after: Data | undefined) => void;
};

type SecondaryBuilder<Vars, Data> = <Secondary>(
  target: (vars: Vars) => DataTag<QueryKey, Secondary, Error>,
  apply: (
    current: Secondary | undefined,
    vars: Vars,
    after: Data | undefined,
  ) => Secondary | undefined,
) => SecondaryUpdate<Vars, Data>;

function buildSecondary<Vars, Data, Secondary>(
  target: (vars: Vars) => DataTag<QueryKey, Secondary, Error>,
  apply: (
    current: Secondary | undefined,
    vars: Vars,
    after: Data | undefined,
  ) => Secondary | undefined,
): SecondaryUpdate<Vars, Data> {
  return {
    show: (screen, vars, after) =>
      void screen.update(target(vars), (current) => apply(current, vars, after)),
  };
}

type ChangeSpec<Vars, Data, Response, UndoVars> = {
  idempotent: boolean;
  send: (vars: Vars) => Promise<Response>;
  target: (vars: Vars) => DataTag<QueryKey, Data, Error>;
  apply?: (data: Data, vars: Vars) => Data;
  also?: (
    update: SecondaryBuilder<NoInfer<Vars>, NoInfer<Data>>,
  ) => readonly SecondaryUpdate<NoInfer<Vars>, NoInfer<Data>>[];
  alsoChanges?: readonly Area[];
  settle?: (data: Data, response: Response, vars: Vars) => Data;
  ordered?: boolean;
  undo?: {
    by: Change<UndoVars>;
    vars: (vars: Vars, before: Data | undefined) => UndoVars | null;
  };
  failure?: string | false;
  describe?: (vars: Vars, data: Data | undefined) => string;
};

export type Change<Vars> = {
  readonly key: readonly [Area, "change", string];
  readonly ordered: boolean;
  readonly options: (queryClient: QueryClient) => ChangeOptions<Vars>;
  readonly undoFor: (queryClient: QueryClient, vars: Vars) => (() => Promise<unknown>) | null;
  describe(queryClient: QueryClient, vars: Vars): string | null;
  show(screen: Screen, vars: Vars): void;
};

type ChangeOptions<Vars> = {
  mutationKey: readonly unknown[];
  meta: ChangeMeta;
  scope?: { id: string };
  retry?: (failureCount: number, error: Error) => boolean;
  retryDelay?: (attempt: number) => number;
  mutationFn: (vars: Vars) => Promise<unknown>;
  onMutate: (vars: Vars) => ChangeContext;
  onSuccess(response: unknown, vars: Vars): void;
  onError(err: Error, vars: Vars, context: unknown): void;
  onSettled: () => void;
};

export function defineChange<Vars, Data, Response = unknown, UndoVars = never>(
  area: Area,
  name: string,
  spec: ChangeSpec<Vars, Data, Response, UndoVars>,
): Change<Vars> {
  const ordered = spec.ordered ?? false;
  if (spec.undo && !(ordered && spec.undo.by.ordered)) {
    throw new Error(`${area}/${name}: a change and its undo must both be ordered`);
  }
  const key = [area, "change", name] as const;
  const secondaries = spec.also?.(buildSecondary) ?? [];
  const { apply } = spec;
  const show = (screen: Screen, vars: Vars) => {
    const after = screen.update(spec.target(vars), (data) =>
      apply && data !== undefined ? apply(data, vars) : data,
    );
    for (const secondary of secondaries) secondary.show(screen, vars, after);
  };

  return {
    key,
    ordered,
    show,
    options: (queryClient) => ({
      mutationKey: key,
      meta: { idempotent: spec.idempotent },
      ...(ordered && { scope: { id: `${area}-ordered` } }),
      ...(spec.idempotent && {
        retry: (failures: number, error: Error) =>
          shouldSendAgain(error, () => countServerFailure(queryClient, area) ?? failures + 1),
        retryDelay: SEND_AGAIN_AFTER_MS,
      }),
      mutationFn: spec.send,
      onMutate: (vars) => {
        const { screen, snapshots } = recordingScreen(queryClient);
        if (apply || secondaries.length > 0) show(screen, vars);
        return { snapshots };
      },
      onSuccess: (response: Response, vars) => {
        const { settle } = spec;
        if (!settle) return;
        queryClient.setQueryData(spec.target(vars), (data) => data && settle(data, response, vars));
      },
      onError: (err, vars, context) => {
        takeOffScreen(
          queryClient,
          snapshotsIn(context, spec.target(vars)),
          changesAfter(queryClient, area, context),
        );
        if (spec.failure !== false) changeFailed(err, spec.failure ?? DEFAULT_FAILURE);
      },
      onSettled: () => {
        refetchAfterLastChange(queryClient, area);
        for (const other of spec.alsoChanges ?? []) refetchArea(queryClient, other);
      },
    }),
    describe: (queryClient, vars) =>
      spec.describe?.(vars, queryClient.getQueryData(spec.target(vars))) ?? null,
    undoFor: (queryClient, vars) => {
      if (!spec.undo) return null;
      const { by, vars: undoVars } = spec.undo;
      const taken = undoVars(vars, queryClient.getQueryData(spec.target(vars)));
      if (taken === null) return null;
      return () => execute(queryClient, by, taken);
    },
  };
}

export function registerChanges(
  queryClient: QueryClient,
  changes: Record<string, Change<never>>,
): void {
  for (const change of Object.values(changes)) {
    queryClient.setMutationDefaults(change.key, change.options(queryClient));
    registered.set(change.key.join("/"), change);
    queryClient.setQueryDefaults([change.key[0]], {
      persister: keepWhileChanging,
      networkMode: "online",
    });
  }
}

const keepWhileChanging: QueryPersister = (fetchData, context, query) => {
  const area = context.queryKey[0];
  const held =
    query.state.data !== undefined &&
    area !== refetchingArea &&
    showsWaitingChange(context.client, context.queryKey);
  return held ? query.state.data : fetchData(context);
};

function showsWaitingChange(queryClient: QueryClient, queryKey: QueryKey): boolean {
  const hash = hashKey(queryKey);
  return waitingIn(queryClient, queryKey[0]).some(({ state: { context } }) => {
    if (!isContext(context) || !context.snapshots) return true;
    return context.snapshots.some((snapshot) => hashKey(snapshot.queryKey) === hash);
  });
}

let refetchingArea: Area | null = null;

export function forgetEverything(queryClient: QueryClient): void {
  for (const mutation of queryClient.getMutationCache().getAll()) {
    mutation.setOptions({ mutationFn: () => new Promise(() => {}) });
  }
  queryClient.clear();
}

const registered = new Map<string, Pick<Change<unknown>, "describe" | "show">>();

function registeredChange({ mutationKey = [] }: { mutationKey?: QueryKey | undefined }) {
  return registered.get(mutationKey.join("/"));
}

function snapshotsIn(context: unknown, target: QueryKey): readonly Snapshot[] {
  if (!isContext(context)) return [];
  if (context.snapshots) return context.snapshots;
  const savedByOlderApp = "previous" in context ? context.previous : undefined;
  return savedByOlderApp === undefined ? [] : [{ queryKey: target, before: savedByOlderApp }];
}

function countServerFailure(queryClient: QueryClient, area: Area): number | null {
  const beingSent = waitingIn(queryClient, area).find(({ options }) => options.scope);
  const context = beingSent?.state.context;
  if (!isContext(context)) return null;
  context.serverFailures = (context.serverFailures ?? 0) + 1;
  return context.serverFailures;
}

function changesAfter(queryClient: QueryClient, area: Area, context: unknown): LaterChange[] {
  const waiting = waitingIn(queryClient, area);
  const failed = waiting.findIndex(({ state }) => state.context === context);
  if (failed === -1) return [];
  return waiting.slice(failed + 1).map(({ state, options }) => ({
    context: state.context,
    show: (screen) => registeredChange(options)?.show(screen, state.variables),
  }));
}

const AREA_NAMES: Record<Area, string> = {
  shopping: "Shopping",
  chores: "Chores",
  todos: "To-dos",
  "house-info": "House info",
  meals: "Meals",
  away: "Time away",
};

function isArea(value: unknown): value is Area {
  return AREAS.some((area) => area === value);
}

export type WaitingChange = {
  id: number;
  what: string;
  area: string;
  at: number;
};

export function useWaitingChanges(): WaitingChange[] {
  const queryClient = useQueryClient();
  return useMutationState({
    filters: { status: "pending" },
    select: (mutation) => {
      const change = registeredChange(mutation.options);
      const area = mutation.options.mutationKey?.[0];
      return {
        id: mutation.mutationId,
        what: change?.describe(queryClient, mutation.state.variables) ?? "A change",
        area: isArea(area) ? AREA_NAMES[area] : "taskhold",
        at: mutation.state.submittedAt,
      };
    },
  });
}

export function waitingVars<Vars>(
  change: Change<Vars>,
  mutation: { state: { variables: unknown } },
): Vars;
export function waitingVars(
  _change: Change<never>,
  mutation: { state: { variables: unknown } },
): unknown {
  return mutation.state.variables;
}

export function useWaitingVars<Vars>(change: Change<Vars>): Vars[] {
  return useMutationState({
    filters: { mutationKey: change.key, status: "pending" },
    select: (mutation) => waitingVars(change, mutation),
  });
}

export function registerAllChanges(
  queryClient: QueryClient,
  changesByArea: Record<Area, Record<string, Change<never>>>,
): void {
  for (const changes of Object.values(changesByArea)) registerChanges(queryClient, changes);
}

export type UndoOffer = {
  message: string;
  detail?: string;
  onUndo?: () => void;
};

export function runChange<Vars>(
  queryClient: QueryClient,
  change: Change<Vars>,
  vars: Vars,
  offer?: UndoOffer,
): Promise<unknown> {
  const undo = offer ? change.undoFor(queryClient, vars) : null;
  const sent = execute(queryClient, change, vars);
  if (offer && undo) {
    offerUndo(
      offer.message,
      () => {
        offer.onUndo?.();
        undo().catch(() => {});
      },
      { detail: offer.detail },
    );
  }
  return sent;
}

export function startChange<Vars>(
  queryClient: QueryClient,
  change: Change<Vars>,
  vars: Vars,
  offer?: UndoOffer,
): void {
  runChange(queryClient, change, vars, offer).catch(() => {});
}

export function refetchArea(queryClient: QueryClient, area: Area): void {
  if (waitingIn(queryClient, area).length > 0) return;
  void queryClient.invalidateQueries({ queryKey: [area] });
}

function waitingIn(queryClient: QueryClient, area: unknown) {
  return queryClient
    .getMutationCache()
    .findAll({ mutationKey: [area, "change"], status: "pending" });
}

export function refetchEverything(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({
    predicate: ({ queryKey }) => waitingIn(queryClient, queryKey[0]).length === 0,
  });
}

function execute<Vars>(queryClient: QueryClient, change: Change<Vars>, vars: Vars) {
  return queryClient
    .getMutationCache()
    .build(queryClient, change.options(queryClient))
    .execute(vars);
}

function refetchAfterLastChange(queryClient: QueryClient, area: Area) {
  if (waitingIn(queryClient, area).length !== 1) return;
  refetchingArea = area;
  void queryClient.invalidateQueries({ queryKey: [area] });
  refetchingArea = null;
}
