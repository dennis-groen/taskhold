// Business rules for households: who can create, join, manage and see what.
// Talks to the repo only, throws AppErrors, and knows nothing about HTTP.
//
// Every change to who is in a household runs in a transaction that locks the household row,
// so concurrent joins, leaves and removals in one household happen one at a time.
import { transaction, type Executor, type Transaction } from "../../db/db.ts";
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

// An invite code is the only thing needed to join a household, so each account gets a small
// budget of codes that match nothing. With 40-bit codes this makes guessing any household's code
// take far longer than an account is worth.
const INVITE_GUESS_LIMIT = 10;
const INVITE_GUESS_WINDOW = Temporal.Duration.from({ minutes: 15 });

/**
 * The household a user belongs to, or null when they haven't created or joined one. Callers inside
 * a transaction pass it, so they don't wait on the pool for a second connection.
 */
export async function findMembership(
  userId: string,
  executor?: Executor,
): Promise<Membership | null> {
  const membership = await householdsRepo.findMembershipByUserId(userId, executor);
  if (!membership) return null;
  annotate("household", { id: membership.householdId, role: membership.role });
  return { id: membership.householdId, name: membership.householdName, role: membership.role };
}

/** Like findMembership, for features that only work inside a household */
export async function getMembershipOf(userId: string): Promise<Membership> {
  const membership = await findMembership(userId);
  if (!membership) throw notInHousehold();
  return membership;
}

/** Whether someone is in this household right now, e.g. before assigning them something */
export function isMemberOf(
  householdId: string,
  userId: string,
  executor?: Executor,
): Promise<boolean> {
  return householdsRepo.isMember({ householdId, userId }, executor);
}

/** What a household write's work gets: whose household it is, and the transaction to write on */
export type HouseholdScope = {
  householdId: string;
  role: Membership["role"];
  tx: Transaction;
  /** Call once something was written; the household then hears about it when the write commits */
  changed: () => void;
};

/** The topics household writes announce. householdWrites spells them out too: a repo invariant reads them there. */
type WriteTopic = "chores" | "shopping" | "house-info" | "meals" | "away";

/**
 * Writes for a feature whose data belongs to a household and lives under `topic`. Each write runs
 * `work` in one transaction, for a member only: the household is held so nobody leaves or is
 * removed until it commits, and a member who left just before gets notInHousehold. If the work
 * called `changed()`, everyone in the household hears about `topic` when it commits; never when it
 * rolls back. Read results back on `scope.tx` too, so they see the write. `also` are topics the
 * same writes change too: time away changes when chores come due, so its writes are announced as
 * changes to chores as well.
 */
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

/**
 * Like householdWrites, for work the server does on its own (no member asked for it): `work` runs
 * in one transaction with the household held, and everyone hears about `topic` if it called
 * `changed()`. A household that's gone answers null without running it.
 */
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

/**
 * Runs `work` with a `changed()` callback, and if it was called, announces each topic to the
 * household on `tx`: Postgres delivers them only if the transaction commits, never on a rollback.
 */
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

/**
 * The user's membership, with their household held until the transaction ends: shared for writes
 * to its data (householdsRepo.shareHousehold, holders don't wait for each other), or for update
 * when changing who is in it or its invite code (householdsRepo.lockHousehold, one at a time).
 * Read again once held, because a leave or removal may have committed while we waited. The only
 * place a member's household is held; a household deleted meanwhile reads as notInHousehold.
 */
async function holdMembershipOf(
  userId: string,
  tx: Transaction,
  options: { mode: "share" | "update"; ownerOnly?: boolean },
): Promise<Membership> {
  const before = await householdsRepo.findMembershipByUserId(userId, tx);
  if (!before) throw notInHousehold();
  const held =
    options.mode === "share"
      ? await householdsRepo.shareHousehold(before.householdId, tx)
      : (await householdsRepo.lockHousehold(before.householdId, tx)) !== null;
  if (!held) throw notInHousehold();

  const membership = await findMembership(userId, tx);
  if (!membership || membership.id !== before.householdId) throw notInHousehold();
  if (options.ownerOnly && membership.role !== "owner") throw ownerOnly();
  return membership;
}

export async function getHouseholdOf(userId: string): Promise<Household> {
  const membership = await householdsRepo.findMembershipByUserId(userId);
  if (!membership) throw notInHousehold();
  annotate("household", { id: membership.householdId, role: membership.role });
  return getHousehold(membership.householdId);
}

/** Creates a household with the user as its owner. Fails if they're already in one. */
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
    // Throwing rolls back the household created above
    if (!added) throw alreadyInHousehold();
    await membershipChanged({ userId }, tx);
    return created.id;
  });
  annotate("household", { id: householdId, role: "owner" });
  return getHousehold(householdId);
}

/**
 * For the demo (features/demo): a sealed household with `ownerId` as owner and `memberIds` in it,
 * in the caller's transaction. Nobody can join it with its code. Returns its id.
 */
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

/** Adds the user to the household behind the code. Fails if they're already in one. */
export async function acceptInvite(userId: string, rawCode: string): Promise<Household> {
  await refuseDemoUser(userId);
  const household = await findByInviteCode(userId, rawCode);
  await transaction(async (tx) => {
    // The household may have been deleted, or its code replaced, since we looked it up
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
  return getHousehold(household.id);
}

/**
 * Takes the user out of their household. If they were the owner, the member who joined
 * earliest takes over; if they were the last one, the household is deleted. The household gets
 * a new invite code, as when someone is removed.
 */
export async function leaveHousehold(userId: string): Promise<{ householdDeleted: boolean }> {
  // A demo visitor ends the demo instead (DELETE /api/demo)
  await refuseDemoUser(userId);
  return transaction((tx) => leave(userId, tx));
}

/**
 * For deleting an account: leaves the user's household the same way, in the caller's
 * transaction, and does nothing when they aren't in one
 */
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

/** Owner only: removes another member from the owner's household, as takeOut describes */
export async function removeMember(ownerId: string, memberId: string): Promise<Household> {
  if (ownerId === memberId) throw cannotRemoveSelf();

  const householdId = await transaction(async (tx) => {
    const owner = await holdMembershipOf(ownerId, tx, { mode: "update", ownerOnly: true });
    const out = await takeOut(owner.id, memberId, tx);
    if (!out.removed) throw memberNotFound();
    annotate("household", { removed_member_id: memberId });
    return owner.id;
  });
  return getHousehold(householdId);
}

/** Owner only: replaces the invite code, so the old code and link stop working */
export async function regenerateInviteCode(ownerId: string): Promise<Household> {
  const householdId = await transaction(async (tx) => {
    const owner = await holdMembershipOf(ownerId, tx, { mode: "update", ownerOnly: true });
    await replaceInviteCode(owner.id, tx);
    await membershipChanged({ householdId: owner.id }, tx);
    return owner.id;
  });
  return getHousehold(householdId);
}

/**
 * Takes someone out of a household the caller holds for update, however they go: tells the
 * household and the person, then deletes the household if nobody is left, or else replaces the
 * invite code (every member can see it, so the person who went would still know how to rejoin)
 * and records the departure, so House info can tell the rest which codes they knew.
 */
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

async function getHousehold(householdId: string, executor?: Executor): Promise<Household> {
  const household = await householdsRepo.findHouseholdById(householdId, executor);
  // Callers only pass ids they just read or wrote, so a miss means the data changed underneath us
  if (!household) throw new Error(`Household ${householdId} not found`);

  return {
    id: household.id,
    name: household.name,
    inviteCode: household.inviteCode,
    members: household.members.map(({ userId, ...member }) => ({ id: userId, ...member })),
  };
}

/**
 * Looks up the household behind a code, counting misses against the person's guess budget. The
 * budget belongs to their sign-in identity, so a new account for the same Google login doesn't get
 * a fresh one, and their lookups run one at a time, so a burst of guesses can't all pass the check:
 * queued in this process first, so waiting lookups don't hold database connections, then under a
 * database lock for lookups on other API instances.
 */
async function findByInviteCode(userId: string, rawCode: string) {
  const identity = await authService.signInIdentityOf(userId);
  const lookUp = () =>
    transaction(async (tx) => {
      await householdsRepo.lockInviteAttempts(identity, tx);
      const windowStart = Temporal.Now.instant().subtract(INVITE_GUESS_WINDOW);
      const failures = await householdsRepo.countFailedInviteAttempts(identity, windowStart, tx);
      annotate("invite", { recent_failed_attempts: failures });
      if (failures >= INVITE_GUESS_LIMIT) throw tooManyInviteAttempts();

      const code = normalizeInviteCode(rawCode);
      const match = code ? await householdsRepo.findHouseholdByInviteCode(code, tx) : null;
      // A demo household's code is on show to its visitor, but it isn't a way in
      const found = match?.demo ? null : match;
      annotate("invite", { matched: found !== null });
      // Recorded, not thrown, so the miss commits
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

/**
 * Demo accounts stay in the demo household they were made with: they can't start, join or leave
 * one, so a demo account never ends up in a real household that its cleanup would then disturb
 */
async function refuseDemoUser(userId: string): Promise<void> {
  if (await authService.isAnonymous(userId)) throw demoHouseholdOnly();
}

/**
 * Announces, when the transaction commits, that a household's members (or invite code) changed,
 * to everyone in it and to the person who joined or left, whose live stream follows them.
 */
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

/** The household each of these people is in, by user id; someone in none is left out */
export function householdIdsOf(userIds: readonly string[]): Promise<Map<string, string>> {
  return householdsRepo.findHouseholdIds(userIds);
}

/** The ids of everyone in each of these households, by household id */
export function memberIdsOfAll(
  householdIds: readonly string[],
  executor?: Executor,
): Promise<Map<string, string[]>> {
  return householdsRepo.findMemberIds(householdIds, executor);
}

/** The ids of everyone in the household */
export async function memberIdsOf(householdId: string, executor?: Executor): Promise<string[]> {
  const household = await getHousehold(householdId, executor);
  return household.members.map((member) => member.id);
}

/**
 * Who left the household (or was removed) while the user was in it, and when, latest first: for
 * House info, which tells the rest which codes they knew. Kept until forgetDepartures.
 */
export function findDeparturesSeenBy(
  userId: string,
  householdId: string,
): Promise<{ name: string; leftAt: Temporal.Instant }[]> {
  return householdsRepo.findDeparturesSince({ userId, householdId });
}

/** Forgets the household's departures up to `upTo`, once its members have dealt with them */
export function forgetDepartures(
  householdId: string,
  upTo: Temporal.Instant,
  tx: Transaction,
): Promise<void> {
  return householdsRepo.deleteDepartures(householdId, upTo, tx);
}
