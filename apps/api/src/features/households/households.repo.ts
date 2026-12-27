// Data access for households: the only place that queries household tables.
// Functions return plain records and take an optional executor so services can run them in a transaction.
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  notInArray,
  or,
  sql,
} from "drizzle-orm";

import { db, type Executor, type Transaction } from "../../db/db.ts";
import { isUniqueViolation } from "../../db/pg-errors.ts";
import { user } from "../auth/auth.table.ts";
import {
  household,
  householdDeparture,
  householdMember,
  inviteCodeAttempt,
} from "./households.table.ts";
import type { HouseholdRecord, MembershipRecord } from "./households.schema.ts";

export type { HouseholdRecord, MembershipRecord } from "./households.schema.ts";

export async function findMembershipByUserId(
  userId: string,
  executor: Executor = db,
): Promise<MembershipRecord | null> {
  const rows = await executor
    .select({
      householdId: household.id,
      householdName: household.name,
      role: householdMember.role,
    })
    .from(householdMember)
    .innerJoin(household, eq(household.id, householdMember.householdId))
    .where(eq(householdMember.userId, userId))
    .limit(1);
  return rows[0] ?? null;
}

/** The household each of these people is in, by user id; someone in none is left out */
export async function findHouseholdIds(
  userIds: readonly string[],
  executor: Executor = db,
): Promise<Map<string, string>> {
  if (userIds.length === 0) return new Map();
  const rows = await executor
    .select({ userId: householdMember.userId, householdId: householdMember.householdId })
    .from(householdMember)
    .where(inArray(householdMember.userId, [...userIds]));
  return new Map(rows.map((row) => [row.userId, row.householdId]));
}

/** The user ids of each household's members, first to join first, by household id */
export async function findMemberIds(
  householdIds: readonly string[],
  executor: Executor = db,
): Promise<Map<string, string[]>> {
  if (householdIds.length === 0) return new Map();
  const rows = await executor
    .select({ userId: householdMember.userId, householdId: householdMember.householdId })
    .from(householdMember)
    .where(inArray(householdMember.householdId, [...householdIds]))
    .orderBy(asc(householdMember.joinedAt));
  const members = Map.groupBy(rows, (row) => row.householdId);
  return new Map([...members].map(([id, of]) => [id, of.map((row) => row.userId)]));
}

/** Whether the user is currently a member of this household */
export async function isMember(
  ref: { householdId: string; userId: string },
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .select({ id: householdMember.id })
    .from(householdMember)
    .where(
      and(eq(householdMember.householdId, ref.householdId), eq(householdMember.userId, ref.userId)),
    )
    .limit(1);
  return rows.length > 0;
}

export function findHouseholdById(householdId: string, executor: Executor = db) {
  return findHousehold({ id: householdId }, executor);
}

export function findHouseholdByInviteCode(inviteCode: string, executor: Executor = db) {
  return findHousehold({ inviteCode }, executor);
}

async function findHousehold(
  where: { id: string } | { inviteCode: string },
  executor: Executor,
): Promise<HouseholdRecord | null> {
  const row = await executor.query.household.findFirst({
    where,
    with: {
      members: {
        with: { user: { columns: { id: true, name: true, image: true } } },
        orderBy: { joinedAt: "asc" },
      },
    },
  });
  if (!row) return null;

  return {
    id: row.id,
    name: row.name,
    inviteCode: row.inviteCode,
    demo: row.demo,
    members: row.members.map((member) => ({
      userId: member.user.id,
      name: member.user.name,
      image: member.user.image,
      role: member.role,
      joinedAt: member.joinedAt,
    })),
  };
}

/** Returns null when the invite code is already taken, so the caller can try another */
export async function insertHousehold(
  values: Pick<typeof household.$inferInsert, "name" | "inviteCode" | "demo">,
  executor: Executor = db,
): Promise<{ id: string } | null> {
  const rows = await executor
    .insert(household)
    .values(values)
    .onConflictDoNothing({ target: household.inviteCode })
    .returning({ id: household.id });
  return rows[0] ?? null;
}

/** Returns false when the user already belongs to a household (one per user, enforced by the database) */
export async function insertMember(
  values: Pick<typeof householdMember.$inferInsert, "householdId" | "userId" | "role">,
  executor: Executor = db,
): Promise<boolean> {
  return (await insertMembers([values], executor)) > 0;
}

/** Returns how many were added: anyone who already belongs to a household isn't */
export async function insertMembers(
  members: Pick<typeof householdMember.$inferInsert, "householdId" | "userId" | "role">[],
  executor: Executor = db,
): Promise<number> {
  if (members.length === 0) return 0;
  const rows = await executor
    .insert(householdMember)
    .values(members)
    .onConflictDoNothing({ target: householdMember.userId })
    .returning({ id: householdMember.id });
  return rows.length;
}

/**
 * Locks the household row until the transaction ends, so membership changes to one household
 * happen one at a time. Returns null when the household no longer exists.
 */
export async function lockHousehold(
  householdId: string,
  tx: Transaction,
): Promise<{ inviteCode: string } | null> {
  const rows = await tx
    .select({ inviteCode: household.inviteCode })
    .from(household)
    .where(eq(household.id, householdId))
    .for("update");
  return rows[0] ?? null;
}

/**
 * Holds the household row until the transaction ends, so nobody can leave or be removed (which
 * takes lockHousehold) meanwhile. Holders don't wait for each other. Returns false when the
 * household no longer exists.
 */
export async function shareHousehold(householdId: string, tx: Transaction): Promise<boolean> {
  const rows = await tx
    .select({ id: household.id })
    .from(household)
    .where(eq(household.id, householdId))
    .for("key share");
  return rows.length > 0;
}

/**
 * Holds the household the user is in until the transaction ends, as shareHousehold ("share") or
 * lockHousehold ("update") does, without knowing its id first. Returns the id of the household it
 * holds, or null when they're in none. The subselect reads the membership from before any wait
 * for the lock, so it can be stale by then: the caller must read the membership again and compare
 * ids. Keep it a scalar `=`: a join (or `in`, which Postgres plans as one) has other rules for what
 * is locked and checked again after a wait.
 */
export async function holdHouseholdOf(
  userId: string,
  mode: "share" | "update",
  tx: Transaction,
): Promise<string | null> {
  const theirs = tx
    .select({ householdId: householdMember.householdId })
    .from(householdMember)
    .where(eq(householdMember.userId, userId));
  const rows = await tx
    .select({ id: household.id })
    .from(household)
    .where(eq(household.id, theirs))
    .for(mode === "share" ? "key share" : "update");
  return rows[0]?.id ?? null;
}

/** The member who joined first, or null when nobody is left */
export async function findEarliestMember(
  householdId: string,
  executor: Executor = db,
): Promise<{ userId: string } | null> {
  const rows = await executor
    .select({ userId: householdMember.userId })
    .from(householdMember)
    .where(eq(householdMember.householdId, householdId))
    .orderBy(asc(householdMember.joinedAt))
    .limit(1);
  return rows[0] ?? null;
}

/** Returns false when the user wasn't a member of that household */
export async function deleteMember(
  values: { householdId: string; userId: string },
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .delete(householdMember)
    .where(
      and(
        eq(householdMember.householdId, values.householdId),
        eq(householdMember.userId, values.userId),
      ),
    )
    .returning({ id: householdMember.id });
  return rows.length > 0;
}

export async function setMemberRole(
  values: Pick<typeof householdMember.$inferInsert, "householdId" | "userId" | "role">,
  executor: Executor = db,
): Promise<void> {
  await executor
    .update(householdMember)
    .set({ role: values.role })
    .where(
      and(
        eq(householdMember.householdId, values.householdId),
        eq(householdMember.userId, values.userId),
      ),
    );
}

/** Deletes the household; its memberships go with it (ON DELETE CASCADE) */
export async function deleteHousehold(householdId: string, executor: Executor = db): Promise<void> {
  await executor.delete(household).where(eq(household.id, householdId));
}

/** Returns false when another household already uses the new code, so the caller can try another */
export async function updateInviteCode(
  householdId: string,
  inviteCode: string,
  executor: Executor = db,
): Promise<boolean> {
  try {
    // A savepoint, so a duplicate code doesn't abort the caller's transaction
    await executor.transaction(async (savepoint) => {
      await savepoint.update(household).set({ inviteCode }).where(eq(household.id, householdId));
    });
    return true;
  } catch (err) {
    if (isUniqueViolation(err, "household_invite_code_unique")) return false;
    throw err;
  }
}

/**
 * Takes a lock on one person's invite guesses until the transaction ends, so their concurrent
 * lookups count and record misses one at a time instead of all reading the same count
 */
export async function lockInviteAttempts(identity: string, tx: Transaction): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${identity}, 0))`);
}

/** How many codes this person tried since `since` that matched no household */
export async function countFailedInviteAttempts(
  identity: string,
  since: Temporal.Instant,
  executor: Executor = db,
): Promise<number> {
  const rows = await executor
    .select({ count: count() })
    .from(inviteCodeAttempt)
    .where(
      and(eq(inviteCodeAttempt.identity, identity), gte(inviteCodeAttempt.attemptedAt, since)),
    );
  return rows[0]?.count ?? 0;
}

/**
 * Records a code that matched no household, and drops this person's attempts older than
 * `prunedBefore` (and old rows from before attempts had an identity)
 */
export async function recordFailedInviteAttempt(
  identity: string,
  prunedBefore: Temporal.Instant,
  executor: Executor = db,
): Promise<void> {
  await executor.insert(inviteCodeAttempt).values({ identity });
  await executor
    .delete(inviteCodeAttempt)
    .where(
      and(
        or(eq(inviteCodeAttempt.identity, identity), isNull(inviteCodeAttempt.identity)),
        lt(inviteCodeAttempt.attemptedAt, prunedBefore),
      ),
    );
}

/** Records that the user left the household now, under the name they have at this moment */
export async function insertDeparture(
  values: { householdId: string; userId: string },
  executor: Executor = db,
): Promise<void> {
  const rows = await executor
    .select({ name: user.name })
    .from(user)
    .where(eq(user.id, values.userId));
  await executor
    .insert(householdDeparture)
    .values({ householdId: values.householdId, name: rows[0]?.name ?? "Someone" });
  // Only the latest few matter, and names shouldn't pile up after people delete their accounts
  const kept = executor
    .select({ id: householdDeparture.id })
    .from(householdDeparture)
    .where(eq(householdDeparture.householdId, values.householdId))
    .orderBy(desc(householdDeparture.leftAt))
    .limit(DEPARTURES_KEPT);
  await executor
    .delete(householdDeparture)
    .where(
      and(
        eq(householdDeparture.householdId, values.householdId),
        notInArray(householdDeparture.id, kept),
      ),
    );
}

/** How many departures a household keeps, latest first */
const DEPARTURES_KEPT = 10;

/** Who left the household after the user joined it, and when, latest first */
export function findDeparturesSince(
  ref: { userId: string; householdId: string },
  executor: Executor = db,
): Promise<{ name: string; leftAt: Temporal.Instant }[]> {
  return executor
    .select({ name: householdDeparture.name, leftAt: householdDeparture.leftAt })
    .from(householdDeparture)
    .innerJoin(
      householdMember,
      and(
        eq(householdMember.householdId, householdDeparture.householdId),
        eq(householdMember.userId, ref.userId),
      ),
    )
    .where(
      and(
        eq(householdDeparture.householdId, ref.householdId),
        gt(householdDeparture.leftAt, householdMember.joinedAt),
      ),
    )
    .orderBy(desc(householdDeparture.leftAt));
}

/** Forgets the household's departures up to and including `upTo` */
export async function deleteDepartures(
  householdId: string,
  upTo: Temporal.Instant,
  executor: Executor = db,
): Promise<void> {
  await executor
    .delete(householdDeparture)
    .where(
      and(eq(householdDeparture.householdId, householdId), lte(householdDeparture.leftAt, upTo)),
    );
}
