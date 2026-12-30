import { and, desc, eq, exists, inArray, isNull, lt, lte, ne, notInArray, or } from "drizzle-orm";

import { db, type Executor } from "../../db/db.ts";
import { pushSubscription, reminderSetting } from "./reminders.table.ts";

export type SubscriptionValues = {
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};
export type SubscriptionRecord = Pick<SubscriptionValues, "endpoint" | "p256dh" | "auth">;
export type SettingRecord = typeof reminderSetting.$inferSelect;

export async function upsertSubscription(
  values: SubscriptionValues,
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .insert(pushSubscription)
    .values(values)
    .onConflictDoUpdate({
      target: pushSubscription.endpoint,
      set: {
        userId: values.userId,
        p256dh: values.p256dh,
        auth: values.auth,
        createdAt: Temporal.Now.instant(),
      },
      setWhere: eq(pushSubscription.auth, values.auth),
    })
    .returning({ id: pushSubscription.id });
  return rows.length > 0;
}

export async function deleteOldestSubscriptions(
  userId: string,
  keep: number,
  executor: Executor = db,
): Promise<number> {
  const newest = executor
    .select({ id: pushSubscription.id })
    .from(pushSubscription)
    .where(eq(pushSubscription.userId, userId))
    .orderBy(desc(pushSubscription.createdAt), desc(pushSubscription.id))
    .limit(keep);
  const rows = await executor
    .delete(pushSubscription)
    .where(and(eq(pushSubscription.userId, userId), notInArray(pushSubscription.id, newest)))
    .returning({ id: pushSubscription.id });
  return rows.length;
}

export async function deleteSubscription(
  ref: { userId: string; endpoint: string },
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .delete(pushSubscription)
    .where(
      and(eq(pushSubscription.userId, ref.userId), eq(pushSubscription.endpoint, ref.endpoint)),
    )
    .returning({ id: pushSubscription.id });
  return rows.length > 0;
}

export async function deleteOtherSubscriptions(
  userId: string,
  keepEndpoint: string | undefined,
  executor: Executor = db,
): Promise<number> {
  const rows = await executor
    .delete(pushSubscription)
    .where(
      and(
        eq(pushSubscription.userId, userId),
        keepEndpoint === undefined ? undefined : ne(pushSubscription.endpoint, keepEndpoint),
      ),
    )
    .returning({ id: pushSubscription.id });
  return rows.length;
}

export async function deleteSubscriptionsByEndpoint(
  endpoints: readonly string[],
  executor: Executor = db,
): Promise<void> {
  if (endpoints.length === 0) return;
  await executor.delete(pushSubscription).where(inArray(pushSubscription.endpoint, [...endpoints]));
}

const subscriptionFields = {
  endpoint: pushSubscription.endpoint,
  p256dh: pushSubscription.p256dh,
  auth: pushSubscription.auth,
};

export async function findSubscriptions(
  userId: string,
  executor: Executor = db,
): Promise<SubscriptionRecord[]> {
  return (await findSubscriptionsOfAll([userId], executor)).get(userId) ?? [];
}

export async function findSubscriptionsOfAll(
  userIds: readonly string[],
  executor: Executor = db,
): Promise<Map<string, SubscriptionRecord[]>> {
  if (userIds.length === 0) return new Map();
  const rows = await executor
    .select({ userId: pushSubscription.userId, ...subscriptionFields })
    .from(pushSubscription)
    .where(inArray(pushSubscription.userId, [...userIds]));
  return Map.groupBy(rows, ({ userId }) => userId);
}

export async function findSetting(
  userId: string,
  executor: Executor = db,
): Promise<SettingRecord | null> {
  const [row] = await executor
    .select()
    .from(reminderSetting)
    .where(eq(reminderSetting.userId, userId));
  return row ?? null;
}

export async function upsertSetting(
  values: { userId: string; remindAt: Temporal.PlainTime; timeZone: string },
  executor: Executor = db,
): Promise<void> {
  await executor
    .insert(reminderSetting)
    .values(values)
    .onConflictDoUpdate({ target: reminderSetting.userId, set: { timeZone: values.timeZone } });
}

export async function updateSettings(
  userId: string,
  changes: Partial<{ remindAt: Temporal.PlainTime; dailySummary: boolean; shoppingTrips: boolean }>,
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .update(reminderSetting)
    .set(changes)
    .where(eq(reminderSetting.userId, userId))
    .returning({ userId: reminderSetting.userId });
  return rows.length > 0;
}

export async function findDailySummarySettings(executor: Executor = db): Promise<SettingRecord[]> {
  return executor
    .select()
    .from(reminderSetting)
    .where(
      and(
        eq(reminderSetting.dailySummary, true),
        exists(
          executor
            .select({ id: pushSubscription.id })
            .from(pushSubscription)
            .where(eq(pushSubscription.userId, reminderSetting.userId)),
        ),
      ),
    );
}

export async function claimDay(
  userId: string,
  date: Temporal.PlainDate,
  now: Temporal.Instant,
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .update(reminderSetting)
    .set({ lastSentOn: date, retryAt: null })
    .where(
      and(
        eq(reminderSetting.userId, userId),
        or(isNull(reminderSetting.lastSentOn), lt(reminderSetting.lastSentOn, date)),
        or(isNull(reminderSetting.retryAt), lte(reminderSetting.retryAt, now)),
      ),
    )
    .returning({ userId: reminderSetting.userId });
  return rows.length > 0;
}

export async function giveBackDay(
  userId: string,
  date: Temporal.PlainDate,
  retryAt: Temporal.Instant,
  executor: Executor = db,
): Promise<void> {
  await executor
    .update(reminderSetting)
    .set({ lastSentOn: null, retryAt })
    .where(and(eq(reminderSetting.userId, userId), eq(reminderSetting.lastSentOn, date)));
}

export async function claimTestSend(
  userId: string,
  sentBefore: Temporal.Instant,
  executor: Executor = db,
): Promise<boolean> {
  const rows = await executor
    .update(reminderSetting)
    .set({ lastTestAt: Temporal.Now.instant() })
    .where(
      and(
        eq(reminderSetting.userId, userId),
        or(isNull(reminderSetting.lastTestAt), lt(reminderSetting.lastTestAt, sentBefore)),
      ),
    )
    .returning({ userId: reminderSetting.userId });
  return rows.length > 0;
}

export async function findTripListenerDevices(
  userIds: readonly string[],
  executor: Executor = db,
): Promise<(SubscriptionRecord & { userId: string })[]> {
  if (userIds.length === 0) return [];
  return executor
    .select({ userId: pushSubscription.userId, ...subscriptionFields })
    .from(pushSubscription)
    .innerJoin(reminderSetting, eq(reminderSetting.userId, pushSubscription.userId))
    .where(
      and(inArray(pushSubscription.userId, [...userIds]), eq(reminderSetting.shoppingTrips, true)),
    );
}
