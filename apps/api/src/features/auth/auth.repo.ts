import { and, asc, eq, ne } from "drizzle-orm";

import { db, type Executor } from "../../db/db.ts";
import { account, session, user } from "./auth.table.ts";

export async function deleteUser(userId: string, executor: Executor = db): Promise<boolean> {
  const rows = await executor.delete(user).where(eq(user.id, userId)).returning({ id: user.id });
  return rows.length > 0;
}

export async function isAnonymous(userId: string, executor: Executor = db): Promise<boolean> {
  const rows = await executor
    .select({ isAnonymous: user.isAnonymous })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return rows[0]?.isAnonymous === true;
}

export async function findFirstAccount(
  userId: string,
  executor: Executor = db,
): Promise<{ providerId: string; accountId: string } | null> {
  const rows = await executor
    .select({ providerId: account.providerId, accountId: account.accountId })
    .from(account)
    .where(eq(account.userId, userId))
    .orderBy(asc(account.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

export async function deleteOtherSessions(
  userId: string,
  keepSessionId: string,
  executor: Executor = db,
): Promise<number> {
  const rows = await executor
    .delete(session)
    .where(and(eq(session.userId, userId), ne(session.id, keepSessionId)))
    .returning({ id: session.id });
  return rows.length;
}
