import type { Page } from "@playwright/test";

import type { Scene } from "../scenes.ts";

async function pretendRemindersWork(page: Page) {
  await page.route("**/api/reminders", (route) =>
    route.fulfill({ json: { available: true, publicKey: "AQID", settings: null } }),
  );
  await page.addInitScript(() => {
    Object.defineProperty(Notification, "permission", { get: () => "default" });
  });
}

export const reminderOffer: Scene = async (page, { shot }) => {
  await pretendRemindersWork(page);
  await page.goto("/chores");
  const card = page.getByRole("region", { name: "Daily reminder" });
  await card.waitFor();
  await page.waitForTimeout(400);
  await shot("card");

  await page.getByRole("button", { name: /^Mine/ }).tap();
  await shot("mine");

  await card.getByRole("button", { name: "Turn on" }).tap();
  await page.getByRole("dialog").getByText("Turn on reminders").waitFor();
  await page.waitForTimeout(400);
  await shot("ask");

  await page.getByRole("dialog").getByRole("button", { name: "Not now" }).tap();
  await card.waitFor({ state: "detached" });
  await page.reload();
  await page.getByRole("button", { name: /Water the plants/ }).waitFor();
  await page.waitForTimeout(400);
  await shot("dismissed");
};
