import { api, parseResponse, pathParam, type InferResponseType } from "../../lib/api.ts";
import type { Repeat, RepeatInput } from "../../lib/repeat-rules.ts";

const chores: typeof api.chores = api.chores;

type SentChore = InferResponseType<typeof chores.$get, 200>["chores"][number];
type SentDetail = InferResponseType<(typeof chores)[":choreId"]["$get"], 200>["chore"];

type WithRule<Sent> = Omit<Sent, "repeat" | "repeatRule"> & { repeat: Repeat | null };

export type Chore = WithRule<SentChore>;
export type ChoreDetail = WithRule<SentDetail>;

function withRule<Sent extends SentChore>({ repeatRule, ...chore }: Sent) {
  return { ...chore, repeat: repeatRule };
}

export type ChoreInput = {
  name: string;
  notes: string | null;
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

export type CreateChore = Omit<ChoreInput, "notes"> & { id: string; notes?: string | null };

export async function createChore(input: CreateChore): Promise<ChoreDetail> {
  const { chore } = await parseResponse(chores.$post({ json: input }));
  return withRule(chore);
}

export async function updateChore(
  choreId: string,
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

export type MoveOn = { today: string; entryId?: string; lastOn?: string | null };

export async function completeChore(choreId: string, move: MoveOn): Promise<ChoreDetail> {
  const { chore } = await parseResponse(
    chores[":choreId"].complete.$post({ param: { choreId: pathParam(choreId) }, json: move }),
  );
  return withRule(chore);
}

export async function skipChore(choreId: string, move: MoveOn): Promise<ChoreDetail> {
  const { chore } = await parseResponse(
    chores[":choreId"].skip.$post({ param: { choreId: pathParam(choreId) }, json: move }),
  );
  return withRule(chore);
}

export async function undoCompletion(choreId: string, entryId?: string): Promise<ChoreDetail> {
  const { chore } = await parseResponse(
    chores[":choreId"].undo.$post({ param: { choreId: pathParam(choreId) }, json: { entryId } }),
  );
  return withRule(chore);
}

export async function clearDoneChores(): Promise<number> {
  return (await parseResponse(chores["clear-done"].$post())).removed;
}
