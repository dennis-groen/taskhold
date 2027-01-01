import { noTransaction, transaction, type Executor, type Transaction } from "../../db/db.ts";
import { announceAll, type LiveChange } from "../live/live-changes.ts";
import { oneAtATime } from "../../lib/one-at-a-time.ts";
import { annotate } from "../../lib/wide-event.ts";
import * as authService from "../auth/auth.service.ts";
import * as householdsRepo from "./households.repo.ts";
import {
  alreadyInHousehold,
  cannotRemoveSelf,
  demoHouseholdOnly,
  inviteNotFound,
  memberNotFound,
  notInHousehold,
  ownerOnly,
  tooManyInviteAttempts,
} from "./households.errors.ts";
import type {
  CreateHouseholdInput,
  Household,
  InvitePreview,
  Membership,
} from "./households.schema.ts";
import { generateInviteCode, normalizeInviteCode } from "./invite-code.ts";

const MAX_INVITE_CODE_ATTEMPTS = 5;

const INVITE_GUESS_LIMIT = 10;
const INVITE_GUESS_WINDOW = Temporal.Duration.from({ minutes: 15 });

export async function findMembership(
  userId: string,
  executor: Executor,
): Promise<Membership | null> {
  const membership = await householdsRepo.findMembershipByUserId(userId, executor);
  if (!membership) return null;
  annotate("household", { id: membership.householdId, role: membership.role });
  return { id: membership.householdId, name: membership.householdName, role: membership.role };
}

export async function getMembershipOf(userId: string): Promise<Membership> {
  const membership = await findMembership(userId, noTransaction);
  if (!membership) throw notInHousehold();
  return membership;
}

export function isMemberOf(
  householdId: string,
  userId: string,
  executor: Executor,
): Promise<boolean> {
  return householdsRepo.isMember({ householdId, userId }, executor);
}

export type HouseholdScope = {
  householdId: string;
  role: Membership["role"];
  tx: Transaction;
  changed: () => void;
};

type WriteTopic = "chores" | "shopping" | "house-info" | "meals" | "away";

export function householdWrites(
  topic: "chores" | "shopping" | "house-info" | "meals" | "away",
  ...also: WriteTopic[]
) {
  return async function write<T>(
    userId: string,
    work: (scope: HouseholdScope) => Promise<T>,
  ): Promise<T> {
    return transaction(async (tx) => {
      const membership = await holdMembershipOf(userId, tx, { mode: "share" });
      return runAnnounced(membership.id, [topic, ...also], tx, (changed) =>
        work({ householdId: membership.id, role: membership.role, tx, changed }),
      );
    });
  };
}

export function householdUpkeep(topic: WriteTopic, ...also: WriteTopic[]) {
  return async function write<T>(
    householdId: string,
    work: (scope: Omit<HouseholdScope, "role">) => Promise<T>,
  ): Promise<T | null> {
    return transaction(async (tx) => {
      if (!(await householdsRepo.shareHousehold(householdId, tx))) return null;
      return runAnnounced(householdId, [topic, ...also], tx, (changed) =>
        work({ householdId, tx, changed }),
      );
    });
  };
}

async function runAnnounced<T>(
  householdId: string,
  topics: WriteTopic[],
  tx: Transaction,
  work: (changed: () => void) => Promise<T>,
): Promise<T> {
  let changed = false;
  const result = await work(() => {
    changed = true;
  });
  if (changed) {
    await announceAll(
      topics.map((topic) => ({ householdId, topic })),
      tx,
    );
  }
  return result;
}

async function holdMembershipOf(
  userId: string,
  tx: Transaction,
  options: { mode: "share" | "update"; ownerOnly?: boolean },
): Promise<Membership> {
  const heldId = await householdsRepo.holdHouseholdOf(userId, options.mode, tx);
  if (!heldId) throw notInHousehold();

  const membership = await findMembership(userId, tx);
  if (!membership || membership.id !== heldId) throw notInHousehold();
  if (options.ownerOnly && membership.role !== "owner") throw ownerOnly();
  return membership;
}

export async function getHouseholdOf(userId: string): Promise<Household> {
  const membership = await householdsRepo.findMembershipByUserId(userId, noTransaction);
  if (!membership) throw notInHousehold();
  annotate("household", { id: membership.householdId, role: membership.role });
  return getHousehold(membership.householdId, noTransaction);
}

export async function createHousehold(
  userId: string,
  name: CreateHouseholdInput["name"],
): Promise<Household> {
  await refuseDemoUser(userId);
  const householdId = await transaction(async (tx) => {
    const created = await insertWithFreshInviteCode({ name, demo: false }, tx);
    const added = await householdsRepo.insertMember(
      { householdId: created.id, userId, role: "owner" },
      tx,
    );
    if (!added) throw alreadyInHousehold();
    await membershipChanged({ userId }, tx);
    return created.id;
  });
  annotate("household", { id: householdId, role: "owner" });
  return getHousehold(householdId, noTransaction);
}

export async function createDemoHousehold(
  input: { name: string; ownerId: string; memberIds: string[] },
  tx: Transaction,
): Promise<string> {
  const created = await insertWithFreshInviteCode({ name: input.name, demo: true }, tx);
  const members = [
    { householdId: created.id, userId: input.ownerId, role: "owner" as const },
    ...input.memberIds.map((userId) => ({
      householdId: created.id,
      userId,
      role: "member" as const,
    })),
  ];
  const added = await householdsRepo.insertMembers(members, tx);
  if (added < members.length) throw alreadyInHousehold();
  await membershipChanged({ userId: input.ownerId }, tx);
  return created.id;
}

export async function previewInvite(userId: string, rawCode: string): Promise<InvitePreview> {
  await refuseDemoUser(userId);
  const household = await findByInviteCode(userId, rawCode);
  return {
    householdName: household.name,
    members: household.members.map(({ name, image }) => ({ name, image })),
  };
}

export async function acceptInvite(userId: string, rawCode: string): Promise<Household> {
  await refuseDemoUser(userId);
  const household = await findByInviteCode(userId, rawCode);
  await transaction(async (tx) => {
    const locked = await householdsRepo.lockHousehold(household.id, tx);
    if (!locked || locked.inviteCode !== household.inviteCode) throw inviteNotFound();

    const added = await householdsRepo.insertMember(
      { householdId: household.id, userId, role: "member" },
      tx,
    );
    if (!added) throw alreadyInHousehold();
    await membershipChanged({ householdId: household.id, userId }, tx);
  });
  annotate("household", { id: household.id, role: "member" });
  return getHousehold(household.id, noTransaction);
}

export async function leaveHousehold(userId: string): Promise<{ householdDeleted: boolean }> {
  await refuseDemoUser(userId);
  return transaction((tx) => leave(userId, tx));
}

export async function leaveAnyHousehold(userId: string, tx: Transaction): Promise<void> {
  if (await householdsRepo.findMembershipByUserId(userId, tx)) await leave(userId, tx);
}

async function leave(userId: string, tx: Transaction): Promise<{ householdDeleted: boolean }> {
  const membership = await holdMembershipOf(userId, tx, { mode: "update" });
  const out = await takeOut(membership.id, userId, tx);
  if (!out.removed) throw notInHousehold();
  if (out.householdDeleted) return { householdDeleted: true };
  if (membership.role === "owner") {
    await householdsRepo.setMemberRole(
      { householdId: membership.id, userId: out.successor.userId, role: "owner" },
      tx,
    );
    annotate("household", { new_owner_id: out.successor.userId });
  }
  return { householdDeleted: false };
}

export async function removeMember(ownerId: string, memberId: string): Promise<Household> {
  if (ownerId === memberId) throw cannotRemoveSelf();

  const householdId = await transaction(async (tx) => {
    const owner = await holdMembershipOf(ownerId, tx, { mode: "update", ownerOnly: true });
    const out = await takeOut(owner.id, memberId, tx);
    if (!out.removed) throw memberNotFound();
    annotate("household", { removed_member_id: memberId });
    return owner.id;
  });
  return getHousehold(householdId, noTransaction);
}

export async function regenerateInviteCode(ownerId: string): Promise<Household> {
  const householdId = await transaction(async (tx) => {
    const owner = await holdMembershipOf(ownerId, tx, { mode: "update", ownerOnly: true });
    await replaceInviteCode(owner.id, tx);
    await membershipChanged({ householdId: owner.id }, tx);
    return owner.id;
  });
  return getHousehold(householdId, noTransaction);
}

async function takeOut(
  householdId: string,
  userId: string,
  tx: Transaction,
): Promise<
  | { removed: false }
  | { removed: true; householdDeleted: true }
  | { removed: true; householdDeleted: false; successor: { userId: string } }
> {
  if (!(await householdsRepo.deleteMember({ householdId, userId }, tx))) return { removed: false };
  await membershipChanged({ householdId, userId }, tx);

  const successor = await householdsRepo.findEarliestMember(householdId, tx);
  if (!successor) {
    await householdsRepo.deleteHousehold(householdId, tx);
    annotate("household", { deleted: true });
    return { removed: true, householdDeleted: true };
  }
  await replaceInviteCode(householdId, tx);
  await householdsRepo.insertDeparture({ householdId, userId }, tx);
  return { removed: true, householdDeleted: false, successor };
}

async function getHousehold(householdId: string, executor: Executor): Promise<Household> {
  const household = await householdsRepo.findHouseholdById(householdId, executor);
  if (!household) throw new Error(`Household ${householdId} not found`);

  return {
    id: household.id,
    name: household.name,
    inviteCode: household.inviteCode,
    members: household.members.map(({ userId, ...member }) => ({ id: userId, ...member })),
  };
}

async function findByInviteCode(userId: string, rawCode: string) {
  const identity = await authService.signInIdentityOf(userId, noTransaction);
  const lookUp = () =>
    transaction(async (tx) => {
      await householdsRepo.lockInviteAttempts(identity, tx);
      const windowStart = Temporal.Now.instant().subtract(INVITE_GUESS_WINDOW);
      const failures = await householdsRepo.countFailedInviteAttempts(identity, windowStart, tx);
      annotate("invite", { recent_failed_attempts: failures });
      if (failures >= INVITE_GUESS_LIMIT) throw tooManyInviteAttempts();

      const code = normalizeInviteCode(rawCode);
      const match = code ? await householdsRepo.findHouseholdByInviteCode(code, tx) : null;
      const found = match?.demo ? null : match;
      annotate("invite", { matched: found !== null });
      if (!found) await householdsRepo.recordFailedInviteAttempt(identity, windowStart, tx);
      return { household: found, missed: !found };
    });
  const { household, missed } = await oneAtATime(`invite:${identity}`, lookUp);
  if (missed || !household) throw inviteNotFound();
  annotate("invite", { household_id: household.id });
  return household;
}

async function replaceInviteCode(householdId: string, tx: Transaction) {
  for (let attempt = 0; attempt < MAX_INVITE_CODE_ATTEMPTS; attempt++) {
    if (await householdsRepo.updateInviteCode(householdId, generateInviteCode(), tx)) return;
  }
  throw new Error("Could not generate a unique invite code");
}

async function insertWithFreshInviteCode(values: { name: string; demo: boolean }, tx: Transaction) {
  for (let attempt = 0; attempt < MAX_INVITE_CODE_ATTEMPTS; attempt++) {
    const created = await householdsRepo.insertHousehold(
      { ...values, inviteCode: generateInviteCode() },
      tx,
    );
    if (created) return created;
  }
  throw new Error("Could not generate a unique invite code");
}

async function refuseDemoUser(userId: string): Promise<void> {
  if (await authService.isAnonymous(userId, noTransaction)) throw demoHouseholdOnly();
}

async function membershipChanged(
  target: { householdId?: string; userId?: string },
  tx: Transaction,
): Promise<void> {
  const { householdId, userId } = target;
  const changes: LiveChange[] = [];
  if (householdId) changes.push({ householdId, topic: "household" });
  if (userId) changes.push({ userId, topic: "household" });
  await announceAll(changes, tx);
}

export function householdIdsOf(userIds: readonly string[]): Promise<Map<string, string>> {
  return householdsRepo.findHouseholdIds(userIds, noTransaction);
}

export function memberIdsOfAll(
  householdIds: readonly string[],
  executor: Executor,
): Promise<Map<string, string[]>> {
  return householdsRepo.findMemberIds(householdIds, executor);
}

export async function memberIdsOf(householdId: string, executor: Executor): Promise<string[]> {
  const household = await getHousehold(householdId, executor);
  return household.members.map((member) => member.id);
}

export function findDeparturesSeenBy(
  userId: string,
  householdId: string,
): Promise<{ name: string; leftAt: Temporal.Instant }[]> {
  return householdsRepo.findDeparturesSince({ userId, householdId }, noTransaction);
}

export function forgetDepartures(
  householdId: string,
  upTo: Temporal.Instant,
  tx: Transaction,
): Promise<void> {
  return householdsRepo.deleteDepartures(householdId, upTo, tx);
}
