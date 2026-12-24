// Changes: what people do to an area's data (tick an item, mark a chore done, delete a to-do).
// A change shows on screen straight away, waits for a connection when there isn't one, survives the
// app being closed, and is rolled back with a notice if the API turns it down (one the API never
// answered is sent again instead, when sending it twice is safe). Features declare
// their changes here with defineChange; this module does the rest.
import {
  useMutationState,
  useQueryClient,
  type DataTag,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";

import type { Topic } from "@taskhold/api/live-topics";

import { shouldSendAgain } from "./api.ts";
import { changeFailed, offerUndo } from "./feedback.ts";

/**
 * The parts of the app whose data is fetched, refetched and kept on the device as a whole. Each is
 * a live topic (the API's live-topics.ts), so a live update can name the area to refetch.
 */
export const AREAS = [
  "shopping",
  "chores",
  "todos",
  "house-info",
  "meals",
  "away",
] as const satisfies readonly Topic[];

export type Area = (typeof AREAS)[number];

/**
 * A change marked `idempotent` does the same when the API gets it twice. Only those are saved
 * while their request is on its way, because nobody can tell whether a request the app was closed
 * during reached the server (see offline-cache.ts). Others are saved only while they wait for a
 * connection, when they certainly haven't been sent.
 */
export type ChangeMeta = { idempotent: boolean };

const DEFAULT_FAILURE = "Couldn't save that change. Check your connection and try again.";

// The pauses between attempts while the API gives no answer: 1 s, 2 s, 4 s … up to 30 s
const SEND_AGAIN_AFTER_MS = (attempt: number) => Math.min(1_000 * 2 ** attempt, 30_000);

/** A secondary query updated alongside a change's primary target, and rolled back with it */
type SecondaryUpdate<Vars, Data> = {
  readonly run: (queryClient: QueryClient, vars: Vars, after: Data | undefined) => () => void;
};

/**
 * Declares a secondary query updated alongside a change's primary target. Returning `undefined`
 * removes the query if it was cached (or leaves it absent if it wasn't); returning a value writes
 * it, even when it wasn't cached yet. Every touched query is cancelled, snapshotted, and rolled
 * back on error.
 */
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
    run: (queryClient, vars, after) => {
      const queryKey = target(vars);
      void queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData(queryKey);
      const next = apply(previous, vars, after);
      if (next === previous) return () => {};
      if (next === undefined) {
        queryClient.removeQueries({ queryKey, exact: true });
      } else {
        queryClient.setQueryData(queryKey, next);
      }
      return () => {
        if (previous === undefined) {
          queryClient.removeQueries({ queryKey, exact: true });
        } else {
          queryClient.setQueryData(queryKey, previous);
        }
      };
    },
  };
}

/** What a feature says about one of its changes */
type ChangeSpec<Vars, Data, Response, UndoVars> = {
  /** Sending it twice does the same as once (see ChangeMeta). No default: both ways lose data. */
  idempotent: boolean;
  /** The API call. Everything it needs is in `vars`, which are saved with the change. */
  send: (vars: Vars) => Promise<Response>;
  /** The query the change shows in */
  target: (vars: Vars) => DataTag<QueryKey, Data, Error>;
  /**
   * What the target looks like after the change, shown straight away. Leave it out when only the
   * API knows (a due date it works out): the screen then follows `settle` once it's saved.
   */
  apply?: (data: Data, vars: Vars) => Data;
  /** Secondary queries kept in sync with the primary target, and rolled back with it */
  also?: (
    update: SecondaryBuilder<NoInfer<Vars>, NoInfer<Data>>,
  ) => readonly SecondaryUpdate<NoInfer<Vars>, NoInfer<Data>>[];
  /**
   * Other areas whose data the API changes along with this one (time away holds chores), refetched
   * once the change settles, because only the API knows the result. Each waits for the last of its
   * own pending changes, as in refetchArea. Refetched after a change the API turned down as well,
   * which is harmless: that area then still matches the server.
   */
  alsoChanges?: readonly Area[];
  /** Puts the API's answer in the target, for a change without `apply` */
  settle?: (data: Data, response: Response, vars: Vars) => Data;
  /**
   * Runs one after another with the area's other ordered changes, so an undo can't reach the API
   * before what it undoes, and an edit can't arrive after its item went
   */
  ordered?: boolean;
  /** How it's taken back: by which change, with what. `before` is the target before this change. */
  undo?: {
    by: Change<UndoVars>;
    /** Null when there's nothing to take back */
    vars: (vars: Vars, before: Data | undefined) => UndoVars | null;
  };
  /** The notice when the API turns it down; false when the caller shows the error itself */
  failure?: string | false;
  /**
   * What it is, for the list of changes waiting to sync: "Ticked Bananas". `data` is the target as
   * it is now, after the change, so look names up there (or in `vars`).
   */
  describe?: (vars: Vars, data: Data | undefined) => string;
};

/** A change as declared with defineChange. Run it with runChange or startChange; register it with registerChanges. */
export type Change<Vars> = {
  readonly key: readonly [Area, "change", string];
  readonly ordered: boolean;
  /** The query options React Query needs, for this query client */
  readonly options: (queryClient: QueryClient) => ChangeOptions<Vars>;
  /** Sends what takes it back. Judged before the change is applied; null when there's nothing. */
  readonly undoFor: (queryClient: QueryClient, vars: Vars) => (() => Promise<unknown>) | null;
  /** "Ticked Bananas", or null when the change doesn't say */
  readonly describe: (queryClient: QueryClient, vars: Vars) => string | null;
};

type ChangeContext = {
  previous: unknown;
  rollbacks?: readonly (() => void)[];
};

type ChangeOptions<Vars> = {
  mutationKey: readonly unknown[];
  meta: ChangeMeta;
  scope?: { id: string };
  retry?: (failureCount: number, error: Error) => boolean;
  retryDelay?: (attempt: number) => number;
  mutationFn: (vars: Vars) => Promise<unknown>;
  onMutate: (vars: Vars) => ChangeContext;
  onSuccess: (response: unknown, vars: Vars) => void;
  onError: (err: Error, vars: Vars, context: ChangeContext | undefined) => void;
  onSettled: () => void;
};

/**
 * Declares a change in `area`. Its key, `[area, "change", name]`, is saved with it on the device,
 * so renaming a change or changing the shape of its variables strands changes still waiting on
 * people's phones.
 */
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

  return {
    key,
    ordered,
    options: (queryClient) => ({
      mutationKey: key,
      meta: { idempotent: spec.idempotent },
      ...(ordered && { scope: { id: orderedScope(area) } }),
      // No answer from the API (one bar of signal, the server restarting) is the same as no
      // connection: the change waits and is sent again, as it is for a while when the server
      // fails (shouldSendAgain), and only the API turning it down rolls it back. Only for changes that are safe to send twice, since nobody can tell whether a
      // request without an answer arrived.
      ...(spec.idempotent && {
        retry: (failureCount: number, error: Error) => shouldSendAgain(error, failureCount),
        retryDelay: SEND_AGAIN_AFTER_MS,
      }),
      mutationFn: spec.send,
      onMutate: (vars) => {
        const secondaries = spec.also?.(buildSecondary) ?? [];
        if (!spec.apply && secondaries.length === 0) return { previous: undefined };
        const queryKey = spec.target(vars);
        // Cancel any refetch already on its way, and update the cache synchronously so a caller
        // that navigates right after (e.g. opening a newly created list) sees the new data
        void queryClient.cancelQueries({ queryKey });
        const current = queryClient.getQueryData(queryKey);
        const applied = Boolean(spec.apply && current !== undefined);
        // Not on the device (a list that isn't open): nothing to show, but the change is still sent
        const after = spec.apply && current !== undefined ? spec.apply(current, vars) : current;
        if (applied) queryClient.setQueryData(queryKey, after);

        const rollbacks = secondaries.map((secondary) => secondary.run(queryClient, vars, after));
        return { previous: applied ? current : undefined, rollbacks };
      },
      onSuccess: (response, vars) => {
        const { settle } = spec;
        if (!settle) return;
        queryClient.setQueryData(
          spec.target(vars),
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- what spec.send resolved with
          (data) => data && settle(data, response as Response, vars),
        );
      },
      onError: (err, vars, context) => {
        if (context?.previous !== undefined) {
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- read from this target in onMutate
          queryClient.setQueryData(spec.target(vars), context.previous as Data);
        }
        for (const rollback of context?.rollbacks ?? []) rollback();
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

/**
 * Makes each change's options the defaults for its key, so a change saved on the device can run
 * after a restart, before any page has set it up. Call once per area at startup, before the saved
 * copy is restored.
 */
export function registerChanges(
  queryClient: QueryClient,
  changes: Record<string, Change<never>>,
): void {
  for (const change of Object.values(changes)) {
    queryClient.setMutationDefaults(change.key, change.options(queryClient));
    registered.set(change.key.join("/"), change);
  }
}

/** Every change by its key, so one waiting to sync can say what it is */
const registered = new Map<string, Change<never>>();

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

/** A change saved on this device that the API doesn't have yet */
export type WaitingChange = {
  id: number;
  /** "Ticked Bananas"; a plain "A change" when it doesn't say */
  what: string;
  area: string;
  /** When it was made, in epoch milliseconds */
  at: number;
};

/** The changes still waiting for the API, oldest first, for the Offline sheet */
export function useWaitingChanges(): WaitingChange[] {
  const queryClient = useQueryClient();
  return useMutationState({
    filters: { status: "pending" },
    select: (mutation) => {
      const key = mutation.options.mutationKey ?? [];
      const change = registered.get(key.join("/"));
      const [area] = key;
      return {
        id: mutation.mutationId,
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- saved by this change
        what: change?.describe(queryClient, mutation.state.variables as never) ?? "A change",
        area: isArea(area) ? AREA_NAMES[area] : "taskhold",
        at: mutation.state.submittedAt,
      };
    },
  });
}

/**
 * The variables of `change` while it's waiting to sync, e.g. the ticks not yet saved, so their
 * rows can say so
 */
export function useWaitingVars<Vars>(change: Change<Vars>): Vars[] {
  return useMutationState({
    filters: { mutationKey: change.key, status: "pending" },
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- saved by this change
    select: (mutation) => mutation.state.variables as Vars,
  });
}

/** Registers every area's changes at startup. Typed by area, so a new area can't be left out. */
export function registerAllChanges(
  queryClient: QueryClient,
  changesByArea: Record<Area, Record<string, Change<never>>>,
): void {
  for (const changes of Object.values(changesByArea)) registerChanges(queryClient, changes);
}

/** Offered after a change that can be taken back, e.g. "Milk removed" with an Undo button */
export type UndoOffer = {
  message: string;
  /** A second, quieter line: "Next due tomorrow, Fri 20 Nov" */
  detail?: string;
  /** Runs before the undo is sent, e.g. to let go of a row held in place */
  onUndo?: () => void;
};

/**
 * Runs `change`: shows it straight away and sends it, now or once there's a connection. Pass an
 * UndoOffer to offer Undo; nothing is offered when there's nothing to take back. Resolves once the
 * API has it; rejects when it fails, after rolling back (and showing a notice, unless the change
 * is quiet).
 */
export function runChange<Vars>(
  queryClient: QueryClient,
  change: Change<Vars>,
  vars: Vars,
  offer?: UndoOffer,
): Promise<unknown> {
  // Judged before the change is applied, while what it removes is still there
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

/**
 * runChange when nothing has to follow the API: returns at once, and a failure rolls back and says
 * so by itself. Without a connection it waits until there is one, so don't keep a form open on it.
 */
export function startChange<Vars>(
  queryClient: QueryClient,
  change: Change<Vars>,
  vars: Vars,
  offer?: UndoOffer,
): void {
  runChange(queryClient, change, vars, offer).catch(() => {});
}

/**
 * Refetches an area after someone else (or another of the person's devices) changed it, unless the
 * person's own change there is still being saved: refetching then would briefly undo it on screen,
 * and the change refetches when it's done anyway
 */
export function refetchArea(queryClient: QueryClient, area: Area): void {
  if (isChanging(queryClient, area)) return;
  void queryClient.invalidateQueries({ queryKey: [area] });
}

function isChanging(queryClient: QueryClient, area: Area): boolean {
  return queryClient.isMutating({ mutationKey: [area, "change"] }) > 0;
}

/**
 * Refetches everything, after the live stream reconnected or the household changed. Areas where
 * the person's own change is still being saved are left out, for the same reason as in
 * refetchArea: they refetch when the change is done.
 */
export function refetchEverything(queryClient: QueryClient): void {
  const changing = new Set<unknown>(AREAS.filter((area) => isChanging(queryClient, area)));
  void queryClient.invalidateQueries({
    predicate: (query) => !changing.has(query.queryKey[0]),
  });
}

/**
 * Builds the change in the mutation cache and runs it. Not tied to a mounted component, so an Undo
 * tapped after the page has gone still runs.
 */
function execute<Vars>(queryClient: QueryClient, change: Change<Vars>, vars: Vars) {
  return queryClient
    .getMutationCache()
    .build(queryClient, change.options(queryClient))
    .execute(vars);
}

/**
 * Refetches the whole area after the last of several quick changes, so an early response can't
 * undo a later one. Not awaited: the change would count as running until the refetch ends, and
 * the next one would skip its refetch.
 */
function refetchAfterLastChange(queryClient: QueryClient, area: Area) {
  if (queryClient.isMutating({ mutationKey: [area, "change"] }) === 1) {
    void queryClient.invalidateQueries({ queryKey: [area] });
  }
}

function orderedScope(area: Area): string {
  return `${area}-ordered`;
}
