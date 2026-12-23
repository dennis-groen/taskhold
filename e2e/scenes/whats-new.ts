// What's new with a second entry unfolded, and its Show me
import type { Scene } from "../scenes.ts";

export const whatsNew: Scene = async (page, { shot }) => {
  await page.goto("/household/whats-new");
  await page.getByRole("button", { name: "Plan the week in a few taps" }).click();
  await page.getByRole("link", { name: "Show me: Plan the week in a few taps" }).waitFor();
  await page.waitForTimeout(400);
  await shot("list");
};
