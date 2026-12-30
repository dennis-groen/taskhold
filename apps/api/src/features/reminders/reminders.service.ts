// Daily reminders: one push notification a day, at the time each person picks in their own time
// zone, listing their chores and to-dos that are due or overdue. What it lists, and whether it's
// sent at all, is reminder-picks.ts's; this file finds who is due, reads what that needs, and
// sends. Each device subscribes on its own; the time is per person.
import { transaction, type Transaction } from "../../db/db.ts";
import { inBatches } from "../../lib/in-batches.ts";
import { logger } from "../../lib/logger.ts";
import { pushConfigured, sendPush, type PushMessage, type SendPush } from "../../lib/push.ts";
import { annotate, describeError } from "../../lib/wide-event.ts";
import * as authService from "../auth/auth.service.ts";
import * as awayService from "../away/away.service.ts";
import * as choresService from "../chores/chores.service.ts";
import * as householdsService from "../households/households.service.ts";
import * as todosService from "../todos/todos.service.ts";
import { env } from "../../env.ts";
import { pickDailyReminder } from "./reminder-picks.ts";
import * as remindersRepo from "./reminders.repo.ts";
import {
  noReminderDevices,
  pushDeviceTaken,
  remindersNotInDemo,
  remindersOff,
  remindersUnavailable,
  testSentRecently,
} from "./reminders.errors.ts";
import { isPushService, type SettingsInput, type SubscribeInput } from "./reminders.schema.ts";

const DEFAULT_REMIND_AT = Temporal.PlainTime.from("08:00");
// Each device is a push request every day, and a stored endpoint; a household's phones, tablets
// and browsers fit well within this. Subscribing another drops the one subscribed longest ago.
const MAX_DEVICES = 10;
// A test notification goes to every device, so one per person per minute
const TEST_INTERVAL = Temporal.Duration.from({ minutes: 1 });

export async function getStatus(userId: string) {
  const setting = await remindersRepo.findSetting(userId);
  const available = pushConfigured && !(await authService.isAnonymous(userId));
  return {
    available,
    // The key browsers need to subscribe; public by design
    publicKey: available ? (env.VAPID_PUBLIC_KEY ?? null) : null,
    settings: setting && {
      remindAt: setting.remindAt.toString({ smallestUnit: "minute" }),
      timeZone: setting.timeZone,
      dailySummary: setting.dailySummary,
      shoppingTrips: setting.shoppingTrips,
    },
  };
}

/** Turns reminders on for this device. The first device sets the time to 08:00. */
export async function subscribe(userId: string, input: SubscribeInput): Promise<void> {
  if (!pushConfigured) throw remindersUnavailable();
  await refuseDemo(userId);
  const { endpoint, keys } = input.subscription;
  await transaction(async (tx) => {
    const saved = await remindersRepo.upsertSubscription({ userId, endpoint, ...keys }, tx);
    if (!saved) throw pushDeviceTaken();
    const dropped = await remindersRepo.deleteOldestSubscriptions(userId, MAX_DEVICES, tx);
    if (dropped > 0) annotate("reminders", { devices_dropped: dropped });
    await remindersRepo.upsertSetting(
      { userId, remindAt: DEFAULT_REMIND_AT, timeZone: input.timeZone },
      tx,
    );
  });
  annotate("reminders", { subscribed: true });
}

/**
 * Demo accounts get no notifications: a demo lasts a day, and every device is a request to a push
 * service on this server's behalf, so many demos could get the server's key throttled. Without a
 * subscription, the daily summaries and shopping-trip pushes skip them too.
 */
async function refuseDemo(userId: string): Promise<void> {
  if (await authService.isAnonymous(userId)) throw remindersNotInDemo();
}

/** Turns reminders off for this device. Unsubscribing one that's already gone succeeds. */
export async function unsubscribe(userId: string, endpoint: string): Promise<void> {
  const removed = await remindersRepo.deleteSubscription({ userId, endpoint });
  annotate("reminders", { unsubscribed: removed });
}

/**
 * Stops notifications on the person's devices, except the one with `keepEndpoint`: they're being
 * signed out everywhere else, and a lost phone would go on showing what's sent to it.
 */
export async function forgetOtherDevices(
  userId: string,
  keepEndpoint: string | undefined,
  tx: Transaction,
): Promise<void> {
  const removed = await remindersRepo.deleteOtherSubscriptions(userId, keepEndpoint, tx);
  annotate("reminders", { devices_signed_out: removed });
}

export async function updateSettings(userId: string, input: SettingsInput): Promise<void> {
  if (!(await remindersRepo.updateSettings(userId, input))) throw remindersOff();
  annotate("reminders", { settings_changed: Object.keys(input) });
}

/** Sends a notification to each of the person's devices, so they can see reminders work */
export async function sendTest(userId: string, send: SendPush = sendPush): Promise<number> {
  if (!pushConfigured) throw remindersUnavailable();
  await refuseDemo(userId);
  const devices = await remindersRepo.findSubscriptions(userId);
  if (devices.length === 0) throw noReminderDevices();
  const sentBefore = Temporal.Now.instant().subtract(TEST_INTERVAL);
  if (!(await remindersRepo.claimTestSend(userId, sentBefore))) throw testSentRecently();
  const sent = await deliver(
    devices,
    {
      title: "Notifications are on",
      body: "You'll get your daily reminder and shopping trips here.",
      url: "/chores",
      tag: "chore-reminder-test",
    },
    send,
  );
  annotate("reminders", { test_devices: devices.length, test_sent: sent });
  return sent;
}

/**
 * Sends today's summary to everyone whose reminder time has come in their time zone and who
 * hasn't had one today. Runs every minute (reminders.scheduler.ts); after downtime, people whose
 * time passed meanwhile get theirs on the next run.
 */
export async function sendDueReminders(
  now: Temporal.Instant,
  send: SendPush = sendPush,
): Promise<{ people: number; notifications: number; failed: number }> {
  let people = 0;
  let notifications = 0;
  let failed = 0;
  const fail = ({ userId }: { userId: string }, err: unknown) => {
    failed += 1;
    logger.warn(
      { component: "reminders", user_id: userId, error: describeError(err) },
      "Couldn't send a person's chore reminder",
    );
  };

  const due: DuePerson[] = [];
  for (const setting of await remindersRepo.findDailySummarySettings()) {
    try {
      const today = dueToday(setting, now);
      if (today) due.push({ userId: setting.userId, today });
    } catch (err) {
      fail(setting, err);
    }
  }
  await inBatches(due, {
    read: readReminders,
    handle: async (person, reminders) => {
      const sent = await remind(person, reminders, send);
      if (sent === null) return;
      people += 1;
      notifications += sent;
    },
    // One person's trouble mustn't keep everyone after them waiting
    failed: fail,
  });
  return { people, notifications, failed };
}

/** Someone whose reminder time has come, and the date where they are */
type DuePerson = { userId: string; today: Temporal.PlainDate };

/** The person's own date when their reminder time has come and they haven't had today's, else null */
function dueToday(
  setting: remindersRepo.SettingRecord,
  now: Temporal.Instant,
): Temporal.PlainDate | null {
  const local = now.toZonedDateTimeISO(setting.timeZone);
  const today = local.toPlainDate();
  if (Temporal.PlainTime.compare(local.toPlainTime(), setting.remindAt) < 0) return null;
  if (setting.lastSentOn && Temporal.PlainDate.compare(setting.lastSentOn, today) >= 0) return null;
  return today;
}

/** What these people's reminders need, read together so more people don't mean more queries */
async function readReminders(people: readonly DuePerson[]) {
  const userIds = people.map(({ userId }) => userId);
  return {
    away: await awayService.findAway(people.map(({ userId, today }) => ({ userId, day: today }))),
    chores: await choresService.findChoresToRemind(userIds),
    todos: await todosService.findDueTodos(people),
    devices: await remindersRepo.findSubscriptionsOfAll(userIds),
  };
}

/** Sends one person today's summary. Returns how many devices got it; null when nothing was due to send. */
async function remind(
  { userId, today }: DuePerson,
  { away, chores, todos, devices }: Awaited<ReturnType<typeof readReminders>>,
  send: SendPush,
): Promise<number | null> {
  // Claimed one by one, right before sending: two instances (or a slow run overlapping the next)
  // don't both send, and a crash midway costs nobody still waiting their reminder
  if (!(await remindersRepo.claimDay(userId, today))) return null;
  const awayToday = away.has(userId);
  if (awayToday) annotate("reminders", { skipped_away: true });
  const reminder = pickDailyReminder(
    { id: userId, awayToday },
    today,
    (chores.get(userId) ?? []).map(({ id, name, assignee, done, dueOn }) => ({
      id,
      name,
      assigneeId: assignee?.id ?? null,
      done,
      dueOn,
    })),
    todos.get(userId) ?? [],
  );
  if (!reminder) return null;
  return deliver(devices.get(userId) ?? [], reminder, send);
}

/** Tells everyone else in the household who wants to hear about shopping trips. Returns how many devices got it. */
export async function tellHousemates(
  {
    householdId,
    exceptUserId,
    message,
  }: { householdId: string; exceptUserId: string; message: PushMessage },
  send: SendPush = sendPush,
): Promise<number> {
  if (!pushConfigured) return 0;
  const memberIds = await householdsService.memberIdsOf(householdId);
  const devices = await remindersRepo.findTripListenerDevices(
    memberIds.filter((id) => id !== exceptUserId),
  );
  return deliver(devices, message, send);
}

/** A device that gets notifications */
export type Device = remindersRepo.SubscriptionRecord;

/**
 * The devices where these people want to hear about shopping trips, by user id (the shopper hears
 * what's added while they're out the same way). Someone without any is left out.
 */
export async function findTripListeners(
  userIds: readonly string[],
): Promise<Map<string, Device[]>> {
  if (!pushConfigured) return new Map();
  const devices = await remindersRepo.findTripListenerDevices(userIds);
  return Map.groupBy(devices, ({ userId }) => userId);
}

/**
 * Sends to the person's devices at the same time, so one slow push service doesn't hold up the
 * rest, and forgets the devices that no longer exist. Returns how many got it.
 */
export async function deliver(
  devices: readonly Device[],
  message: PushMessage,
  send: SendPush,
): Promise<number> {
  const results = await Promise.all(
    devices.map(async (device) => ({
      endpoint: device.endpoint,
      // Saved before the endpoint check was strict enough: never send to it, and forget it
      result: isPushService(device.endpoint) ? await send(device, message) : "gone",
    })),
  );
  const gone = results.filter(({ result }) => result === "gone");
  await remindersRepo.deleteSubscriptionsByEndpoint(gone.map(({ endpoint }) => endpoint));
  return results.filter(({ result }) => result === "sent").length;
}
