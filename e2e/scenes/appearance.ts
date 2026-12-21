// Picking a layout on Appearance: by keyboard, so its focus ring shows, and then the list it changes
import type { Scene } from "../scenes.ts";

export const appearance: Scene = async (page, { firstList, shot }) => {
  await page.goto("/household/appearance");
  const right = page.getByRole("radio", { name: "Right-handed" });
  await right.focus();
  await right.press("ArrowLeft");
  await page.locator("html[data-ticks='left']").waitFor();
  await page.waitForTimeout(300);
  await shot("left-handed");

  // A tap anywhere on a tile picks it, and the choice outlives a reload
  await page.getByRole("radio", { name: "Right-handed" }).click();
  await page.locator("html:not([data-ticks])").waitFor();
  await page.getByRole("radio", { name: "Left-handed" }).click();
  await page.reload();
  await page.getByRole("radio", { name: "Left-handed", checked: true }).waitFor();
  if (!firstList) return;
  await page.goto(firstList);
  await page.getByRole("checkbox").first().waitFor();
  await shot("list");
};
