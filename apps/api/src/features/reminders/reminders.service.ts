import { noTransaction, transaction, type Transaction } from "../../db/db.ts";
import { inBatches } from "../../lib/in-batches.ts";
import { logger } from "../../lib/logger.ts";
import {
  pushConfigured,
  sendPush,
  type PushMessage,
  type PushResult,
  type SendPush,
} from "../../lib/push.ts";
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
const MAX_DEVICES = 10;
const TEST_INTERVAL = Temporal.Duration.from({ minutes: 1 });
const RETRY_AFTER = Temporal.Duration.from({ minutes: 10 });
const RETRIES_START_WITHIN = Temporal.Duration.from({ seconds: 30 });

export async function getStatus(userId: string) {
  const setting = await remindersRepo.findSetting(userId, noTransaction);
  const available = pushConfigured && !(await authService.isAnonymous(userId, noTransaction));
  return {
    available,
    publicKey: available ? (env.VAPID_PUBLIC_KEY ?? null) : null,
    settings: setting && {
      remindAt: setting.remindAt.toString({ smallestUnit: "minute" }),
      timeZone: setting.timeZone,
      dailySummary: setting.dailySummary,
      shoppingTrips: setting.shoppingTrips,
    },
  };
}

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

async function refuseDemo(userId: string): Promise<void> {
  if (await authService.isAnonymous(userId, noTransaction)) throw remindersNotInDemo();
}

export async function unsubscribe(userId: string, endpoint: string): Promise<void> {
  const removed = await remindersRepo.deleteSubscription({ userId, endpoint }, noTransaction);
  annotate("reminders", { unsubscribed: removed });
}

export async function forgetOtherDevices(
  userId: string,
  keepEndpoint: string | undefined,
  tx: Transaction,
): Promise<void> {
  const removed = await remindersRepo.deleteOtherSubscriptions(userId, keepEndpoint, tx);
  annotate("reminders", { devices_signed_out: removed });
}

export async function updateSettings(userId: string, input: SettingsInput): Promise<void> {
  if (!(await remindersRepo.updateSettings(userId, input, noTransaction))) throw remindersOff();
  annotate("reminders", { settings_changed: Object.keys(input) });
}

export async function sendTest(userId: string, send: SendPush = sendPush): Promise<number> {
  if (!pushConfigured) throw remindersUnavailable();
  await refuseDemo(userId);
  const devices = await remindersRepo.findSubscriptions(userId, noTransaction);
  if (devices.length === 0) throw noReminderDevices();
  const sentBefore = Temporal.Now.instant().subtract(TEST_INTERVAL);
  if (!(await remindersRepo.claimTestSend(userId, sentBefore, noTransaction)))
    throw testSentRecently();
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

export async function sendDueReminders(
  now: Temporal.Instant,
  {
    send = sendPush,
    clock = () => Temporal.Now.instant(),
    signal,
  }: { send?: SendPush; clock?: () => Temporal.Instant; signal?: AbortSignal } = {},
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

  const firstTries: DuePerson[] = [];
  const retries: (DuePerson & { retryAt: Temporal.Instant })[] = [];
  for (const setting of await remindersRepo.findDailySummarySettings(noTransaction)) {
    try {
      const today = dueToday(setting, now);
      if (!today) continue;
      const { userId, retryAt } = setting;
      if (retryAt) retries.push({ userId, today, retryAt });
      else firstTries.push({ userId, today });
    } catch (err) {
      fail(setting, err);
    }
  }
  const handle = async (person: DuePerson, reminders: Reminders) => {
    const sent = await remind(person, reminders, send, clock);
    if (sent === null) return;
    people += 1;
    notifications += sent;
  };
  await inBatches(firstTries, { read: readReminders, handle, failed: fail }, { signal });

  const stopRetriesAt = clock().add(RETRIES_START_WITHIN);
  await inBatches(
    retries.toSorted((a, b) => Temporal.Instant.compare(a.retryAt, b.retryAt)),
    {
      read: readReminders,
      handle: async (person, reminders) => {
        if (Temporal.Instant.compare(clock(), stopRetriesAt) >= 0) return;
        await handle(person, reminders);
      },
      failed: fail,
    },
    { signal },
  );
  return { people, notifications, failed };
}

type DuePerson = { userId: string; today: Temporal.PlainDate };

function dueToday(
  setting: remindersRepo.SettingRecord,
  now: Temporal.Instant,
): Temporal.PlainDate | null {
  const local = now.toZonedDateTimeISO(setting.timeZone);
  const today = local.toPlainDate();
  if (Temporal.PlainTime.compare(local.toPlainTime(), setting.remindAt) < 0) return null;
  if (setting.retryAt && Temporal.Instant.compare(now, setting.retryAt) < 0) return null;
  if (setting.lastSentOn && Temporal.PlainDate.compare(setting.lastSentOn, today) >= 0) return null;
  return today;
}

async function readReminders(people: readonly DuePerson[]) {
  const userIds = people.map(({ userId }) => userId);
  return {
    away: await awayService.findAway(people.map(({ userId, today }) => ({ userId, day: today }))),
    chores: await choresService.findChoresToRemind(userIds),
    todos: await todosService.findDueTodos(people),
    devices: await remindersRepo.findSubscriptionsOfAll(userIds, noTransaction),
  };
}

type Reminders = Awaited<ReturnType<typeof readReminders>>;

async function remind(
  { userId, today }: DuePerson,
  { away, chores, todos, devices }: Reminders,
  send: SendPush,
  clock: () => Temporal.Instant,
): Promise<number | null> {
  if (!(await remindersRepo.claimDay(userId, today, clock(), noTransaction))) return null;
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
  const { sent, unreachable } = await sendToEach(devices.get(userId) ?? [], reminder, send);
  if (sent === 0 && unreachable > 0) {
    await remindersRepo.giveBackDay(userId, today, clock().add(RETRY_AFTER), noTransaction);
  }
  return sent;
}

export async function tellHousemates(
  {
    householdId,
    exceptUserId,
    message,
  }: { householdId: string; exceptUserId: string; message: PushMessage },
  send: SendPush = sendPush,
): Promise<number> {
  if (!pushConfigured) return 0;
  const memberIds = await householdsService.memberIdsOf(householdId, noTransaction);
  const devices = await remindersRepo.findTripListenerDevices(
    memberIds.filter((id) => id !== exceptUserId),
    noTransaction,
  );
  return deliver(devices, message, send);
}

export type Device = remindersRepo.SubscriptionRecord;

export async function findTripListeners(
  userIds: readonly string[],
): Promise<Map<string, Device[]>> {
  if (!pushConfigured) return new Map();
  const devices = await remindersRepo.findTripListenerDevices(userIds, noTransaction);
  return Map.groupBy(devices, ({ userId }) => userId);
}

export async function deliver(
  devices: readonly Device[],
  message: PushMessage,
  send: SendPush,
): Promise<number> {
  return (await sendToEach(devices, message, send)).sent;
}

async function sendToEach(
  devices: readonly Device[],
  message: PushMessage,
  send: SendPush,
): Promise<{ sent: number; unreachable: number }> {
  const results = await Promise.all(
    devices.map(async (device) => ({
      endpoint: device.endpoint,
      result: isPushService(device.endpoint) ? await send(device, message) : "gone",
    })),
  );
  const gone = results.filter(({ result }) => result === "gone");
  await remindersRepo.deleteSubscriptionsByEndpoint(
    gone.map(({ endpoint }) => endpoint),
    noTransaction,
  );
  const count = (wanted: PushResult) => results.filter(({ result }) => result === wanted).length;
  return { sent: count("sent"), unreachable: count("failed") };
}
