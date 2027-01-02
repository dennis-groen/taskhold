import { expect, test } from "@playwright/test";

const PUBLIC_KEY = Buffer.from(new Uint8Array(65).fill(4)).toString("base64url");

type Settings = {
  remindAt: string;
  timeZone: string;
  dailySummary: boolean;
  shoppingTrips: boolean;
};

const noop = () => {};

function heldAnswers() {
  let release = noop;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { released, release };
}

test("the notification switches turn the moment they're tapped", async ({ page }) => {
  let answers = heldAnswers();
  await page.route("**/api/test/push-service", async (route) => {
    await answers.released;
    await route.fulfill({ json: {} });
  });
  await page.addInitScript(() => {
    const key = new Uint8Array(65).fill(4).buffer;
    const subscription = {
      endpoint: "https://push.example/device",
      options: { applicationServerKey: key },
      toJSON: () => ({
        endpoint: "https://push.example/device",
        keys: { p256dh: "p".repeat(87), auth: "a".repeat(22) },
      }),
      unsubscribe: async () => true,
    };
    let subscribed = false;
    const registration = {
      pushManager: {
        getSubscription: async () => (subscribed ? subscription : null),
        subscribe: async () => {
          await fetch("/api/test/push-service");
          subscribed = true;
          return subscription;
        },
      },
    };
    Object.defineProperty(navigator.serviceWorker, "getRegistration", {
      value: async () => registration,
    });
    Object.defineProperty(Notification, "permission", { get: () => "granted" });
    Notification.requestPermission = async () => "granted";
  });

  let settings: Settings | null = null;
  const status = () => ({ available: true, publicKey: PUBLIC_KEY, settings });
  await page.route("**/api/reminders", (route) => route.fulfill({ json: status() }));
  await page.route("**/api/reminders/subscription", async (route) => {
    await answers.released;
    settings = {
      remindAt: "08:00",
      timeZone: "Europe/Amsterdam",
      dailySummary: true,
      shoppingTrips: false,
    };
    await route.fulfill({ json: status() });
  });
  await page.route("**/api/reminders/settings", async (route) => {
    await answers.released;
    const patch: unknown = route.request().postDataJSON();
    if (settings && typeof patch === "object" && patch !== null) {
      settings = { ...settings, ...patch };
    }
    await route.fulfill({ json: status() });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/today/);
  await page.goto("/household/notifications");

  const notifications = page.getByRole("switch", { name: /Notifications on this device/ });
  await expect(notifications).not.toBeChecked();
  await notifications.click();
  await expect(notifications).toBeChecked();
  answers.release();

  const shopping = page.getByRole("switch", { name: /When someone goes shopping/ });
  await expect(shopping).toBeEnabled();
  await expect(notifications).toBeChecked();

  answers = heldAnswers();
  await shopping.click();
  await expect(shopping).toBeChecked();
  answers.release();

  await expect(shopping).toBeEnabled();
  await expect(shopping).toBeChecked();
  await expect(notifications).toBeChecked();
});
