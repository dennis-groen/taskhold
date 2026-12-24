import {
  api,
  parseResponse,
  pathParam,
  type InferRequestType,
  type InferResponseType,
} from "@/lib/api.ts";

const chores = api.chores;

export type Chore = InferResponseType<typeof chores.$get, 200>["chores"][number];
export type ChoreDetail = InferResponseType<(typeof chores)[":choreId"]["$get"], 200>["chore"];
/** A repeat rule as the API answers with it: a fixed one carries its anchor */
export type Repeat = NonNullable<Chore["repeat"]>;
/** A repeat rule as it's sent: a fixed one is anchored on the due date it's sent with */
export type RepeatInput = NonNullable<InferRequestType<typeof chores.$post>["json"]["repeat"]>;
export type FixedRepeatInput = Extract<RepeatInput, { kind: "fixed" }>;

export type ChoreInput = {
  name: string;
  repeat: RepeatInput | null;
  dueOn: string | null;
  assigneeId: string | null;
};

export async function fetchChores(): Promise<Chore[]> {
  return (await parseResponse(chores.$get())).chores;
}

export async function fetchChore(choreId: string): Promise<ChoreDetail> {
  return (await parseResponse(chores[":choreId"].$get({ param: { choreId: pathParam(choreId) } })))
    .chore;
}

export async function createChore(input: ChoreInput & { id: string }): Promise<ChoreDetail> {
  return (await parseResponse(chores.$post({ json: input }))).chore;
}

export async function updateChore(
  choreId: string,
  changes: Partial<ChoreInput>,
): Promise<ChoreDetail> {
  return (
    await parseResponse(
      chores[":choreId"].$patch({ param: { choreId: pathParam(choreId) }, json: changes }),
    )
  ).chore;
}

export async function deleteChore(choreId: string): Promise<void> {
  await parseResponse(chores[":choreId"].$delete({ param: { choreId: pathParam(choreId) } }));
}

/**
 * Marks the chore done today, `today` being the date on this device. `completionId` is the app's own
 * id for the history entry, so sending it twice makes one.
 */
export async function completeChore(
  choreId: string,
  today: string,
  completionId?: string,
): Promise<ChoreDetail> {
  return (
    await parseResponse(
      chores[":choreId"].complete.$post({
        param: { choreId: pathParam(choreId) },
        json: { today, completionId },
      }),
    )
  ).chore;
}

/**
 * Skips a repeating chore this time: its due date moves one interval on, and the skip goes in its
 * history as `completionId`. `today` is the date on this device.
 */
export async function skipChore(
  choreId: string,
  today: string,
  completionId?: string,
): Promise<ChoreDetail> {
  return (
    await parseResponse(
      chores[":choreId"].skip.$post({
        param: { choreId: pathParam(choreId) },
        json: { today, completionId },
      }),
    )
  ).chore;
}

/** Takes back this completion or skip, or without `completionId` the chore's most recent one */
export async function undoCompletion(choreId: string, completionId?: string): Promise<ChoreDetail> {
  return (
    await parseResponse(
      chores[":choreId"].undo.$post({
        param: { choreId: pathParam(choreId) },
        json: { completionId },
      }),
    )
  ).chore;
}

/** Removes one-off chores that are done */
export async function clearDoneChores(): Promise<number> {
  return (await parseResponse(chores["clear-done"].$post())).removed;
}
