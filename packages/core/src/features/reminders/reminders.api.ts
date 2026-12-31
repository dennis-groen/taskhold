import { api, parseResponse, type InferResponseType } from "../../lib/api.ts";

const reminders: typeof api.reminders = api.reminders;

export type ReminderStatus = InferResponseType<typeof reminders.$get, 200>;

export async function fetchReminderStatus(): Promise<ReminderStatus> {
  return parseResponse(reminders.$get());
}

type BrowserSubscription = {
  toJSON: () => { endpoint?: string; keys?: Record<string, string> };
};

export async function saveDevice(subscription: BrowserSubscription): Promise<ReminderStatus> {
  const { endpoint, keys } = subscription.toJSON();
  if (!endpoint || !keys?.p256dh || !keys.auth)
    throw new Error("The browser gave an incomplete subscription.");
  return parseResponse(
    reminders.subscription.$put({
      json: {
        subscription: { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } },
        timeZone: Temporal.Now.timeZoneId(),
      },
    }),
  );
}

export async function updateReminderSettings(changes: {
  remindAt?: string;
  dailySummary?: boolean;
  shoppingTrips?: boolean;
}): Promise<ReminderStatus> {
  return parseResponse(reminders.settings.$patch({ json: changes }));
}

export async function sendTestReminder(): Promise<number> {
  return (await parseResponse(reminders.test.$post())).sent;
}
