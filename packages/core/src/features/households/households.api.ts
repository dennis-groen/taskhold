import {
  api,
  errorCode,
  errorMessage,
  parseResponse,
  pathParam,
  type InferResponseType,
} from "../../lib/api.ts";

const households: typeof api.households = api.households;

export type Household = InferResponseType<typeof households.current.$get, 200>["household"];
export type InvitePreview = InferResponseType<
  (typeof households.invites)[":code"]["preview"]["$post"],
  200
>["invite"];

export async function fetchCurrentHousehold(): Promise<Household> {
  return (await parseResponse(households.current.$get())).household;
}

export async function createHousehold(name: string): Promise<Household> {
  return (await parseResponse(households.$post({ json: { name } }))).household;
}

export async function acceptInvite(code: string): Promise<Household> {
  return (
    await parseResponse(
      households.invites[":code"].accept.$post({ param: { code: pathParam(code) } }),
    )
  ).household;
}

export type InviteLookup =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "found"; invite: InvitePreview }
  | { status: "wrong"; message: string }
  | { status: "failed"; message: string };

export async function lookUpInvite(code: string): Promise<InviteLookup> {
  try {
    const { invite } = await parseResponse(
      households.invites[":code"].preview.$post({ param: { code: pathParam(code) } }),
    );
    return { status: "found", invite };
  } catch (err) {
    return lookupProblem(err);
  }
}

export function lookupProblem(error: unknown): InviteLookup {
  return {
    status: errorCode(error) === "INVITE_NOT_FOUND" ? "wrong" : "failed",
    message: errorMessage(error, "Couldn't check this code. Check your connection and try again."),
  };
}

export async function leaveHousehold(): Promise<{ householdDeleted: boolean }> {
  return parseResponse(households.current.leave.$post());
}

export async function regenerateInviteCode(): Promise<Household> {
  return (await parseResponse(households.current["invite-code"].$post())).household;
}

export async function removeMember(userId: string): Promise<Household> {
  return (
    await parseResponse(
      households.current.members[":userId"].$delete({ param: { userId: pathParam(userId) } }),
    )
  ).household;
}
