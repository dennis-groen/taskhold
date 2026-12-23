// Moving to a version with things to tell: marked on Household, then on the list, until it's read
import type { Scene } from "../scenes.ts";

export const whatsNew: Scene = async (page, { shot }) => {
  // As a device that last saw an early entry
  await page.evaluate(() => localStorage.setItem("taskhold-whats-new-seen", "trip-loop"));
  await page.goto("/household");
  await page.getByRole("button", { name: "See what's new" }).click();
  await page.getByRole("button", { name: /New$/ }).nth(1).click();
  await page
    .getByRole("link", { name: /^Show me/ })
    .first()
    .waitFor();
  await page.waitForTimeout(400);
  await shot("list");
};
