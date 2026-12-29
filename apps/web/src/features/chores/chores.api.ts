import { api, parseResponse, pathParam, type InferResponseType } from "@/lib/api.ts";
import type { Repeat, RepeatInput } from "@/lib/repeat-rules.ts";

const chores = api.chores;

type SentChore = InferResponseType<typeof chores.$get, 200>["chores"][number];
type SentDetail = InferResponseType<(typeof chores)[":choreId"]["$get"], 200>["chore"];

/** The API's `repeat` is a stand-in for older apps; here it's the rule itself (`repeatRule`) */
type WithRule<Sent> = Omit<Sent, "repeat" | "repeatRule"> & { repeat: Repeat | null };

export type Chore = WithRule<SentChore>;
export type ChoreDetail = WithRule<SentDetail>;

function withRule<Sent extends SentChore>({ repeatRule, ...chore }: Sent) {
  return { ...chore, repeat: repeatRule };
}

export type ChoreInput = {
  name: string;
  repeat: RepeatInput | null;
  dueOn: string | null;
  assigneeId: string | null;
};

export async function fetchChores(): Promise<Chore[]> {
  return (await parseResponse(chores.$get())).chores.map(withRule);
}

export async function fetchChore(choreId: string): Promise<ChoreDetail> {
  const { chore } = await parseResponse(
    chores[":choreId"].$get({ param: { choreId: pathParam(choreId) } }),
  );
  return withRule(chore);
}

export async function createChore(input: ChoreInput & { id: string }): Promise<ChoreDetail> {
  const { chore } = await parseResponse(chores.$post({ json: input }));
  return withRule(chore);
}

export async function updateChore(
  choreId: string,
  /** With `ifDueOn` and `ifLastOn`, only while it's still due then and last done or skipped then */
  changes: Partial<ChoreInput> & { ifDueOn?: string; ifLastOn?: string | null },
): Promise<ChoreDetail> {
  const { chore } = await parseResponse(
    chores[":choreId"].$patch({ param: { choreId: pathParam(choreId) }, json: changes }),
  );
  return withRule(chore);
}

export async function deleteChore(choreId: string): Promise<void> {
  await parseResponse(chores[":choreId"].$delete({ param: { choreId: pathParam(choreId) } }));
}

/**
 * What a tick or skip says: the date on this device, the id of the history entry it makes, and the
 * day of the newest one shown here. Those saved by older apps only have the date.
 */
export type MoveOn = { today: string; entryId?: string; lastOn?: string | null };

/** Marks the chore done today */
export async function completeChore(choreId: string, move: MoveOn): Promise<ChoreDetail> {
  const { chore } = await parseResponse(
    chores[":choreId"].complete.$post({ param: { choreId: pathParam(choreId) }, json: move }),
  );
  return withRule(chore);
}

/**
 * Skips a repeating chore this time: its due date moves one interval on, and the skip goes in its
 * history.
 */
export async function skipChore(choreId: string, move: MoveOn): Promise<ChoreDetail> {
  const { chore } = await parseResponse(
    chores[":choreId"].skip.$post({ param: { choreId: pathParam(choreId) }, json: move }),
  );
  return withRule(chore);
}

/**
 * Takes back the chore's most recent completion or skip; with `entryId`, only while that's the most
 * recent one
 */
export async function undoCompletion(choreId: string, entryId?: string): Promise<ChoreDetail> {
  const { chore } = await parseResponse(
    chores[":choreId"].undo.$post({ param: { choreId: pathParam(choreId) }, json: { entryId } }),
  );
  return withRule(chore);
}

/** Removes one-off chores that are done */
export async function clearDoneChores(): Promise<number> {
  return (await parseResponse(chores["clear-done"].$post())).removed;
}
