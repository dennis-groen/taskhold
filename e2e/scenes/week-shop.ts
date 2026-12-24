// From a week's lunches to the shopping list: a lunch's sheet with sending at its foot, its ⋯ menu
// and Move, the first send asking which list, the toast clear of the next lunch's sheet, and the
// whole week's shop with what the list has already set apart. Then the days gone by, unfolded.
import type { Scene } from "../scenes.ts";

export const weekShop: Scene = async (page, { shot }) => {
  await page.getByRole("link", { name: "Meals" }).first().click();
  // Next week, whatever day it is: two lunches cooked before, planned from the week's chips
  await page.getByRole("button", { name: "Week after" }).click();
  const starter = page.getByRole("region", { name: "Plan the week" });
  for (let tap = 0; tap < 3; tap += 1) {
    await starter.getByRole("button").first().click();
    await page.waitForTimeout(250);
  }
  await shot("week");

  const lunches = page.getByRole("list", { name: "Lunches" }).getByRole("button");
  const sheet = page.getByRole("dialog").first();
  await lunches.nth(0).click();
  await sheet.getByRole("button", { name: "Send to list" }).waitFor();
  await page.waitForTimeout(400);
  await shot("lunch");
  await sheet.getByRole("button", { name: /^More for/ }).click();
  await page.waitForTimeout(300);
  await shot("lunch-menu");
  await page.getByRole("menuitem", { name: /^Move to another day/ }).click();
  await page.getByRole("heading", { name: "Move to which day?" }).waitFor();
  await page.waitForTimeout(500);
  await shot("move");
  await page.getByRole("button", { name: "Back" }).click();
  await page.waitForTimeout(500);

  await sheet.getByRole("button", { name: "Send to list" }).click();
  await shot("which-list");
  await sheet.getByRole("button", { name: "Groceries", exact: true }).click();
  await sheet.waitFor({ state: "hidden" });
  await shot("sent");
  await lunches.nth(1).click();
  await sheet.getByRole("button", { name: "Send to Groceries" }).waitFor();
  await page.waitForTimeout(500);
  const toast = await page.locator("[data-sonner-toast]").first().boundingBox();
  const close = await sheet.getByRole("button", { name: "Close" }).boundingBox();
  if (toast && close && toast.y + toast.height > close.y)
    throw new Error("The toast covers the open sheet's controls");
  await shot("toast-over-sheet");
  await sheet.getByRole("button", { name: "Close" }).click();
  await sheet.waitFor({ state: "hidden" });

  await page.getByRole("button", { name: "Shop for next week" }).click();
  // A tap on the words leaves a thing out too
  await sheet.getByRole("list", { name: "To add" }).getByRole("listitem").first().click();
  await page.waitForTimeout(400);
  await shot("review");
  await sheet.getByRole("button", { name: /^Add \d+ to Groceries$/ }).click();
  await sheet.waitFor({ state: "hidden" });
  await shot("week-sent");
  // With the last thing added too, the row says it's all there, and so does each lunch's sheet, with
  // the other lists a tap away
  await page.getByRole("button", { name: "Shop for next week" }).click();
  await sheet.getByRole("button", { name: "Add 1 to Groceries" }).click();
  await sheet.waitFor({ state: "hidden" });
  await page.getByText("Everything's on Groceries").waitFor();
  await shot("row-all-on");
  await lunches.nth(2).click();
  await sheet.getByText("Everything's on Groceries").waitFor();
  await page.waitForTimeout(400);
  await shot("already-on");
  await sheet.getByRole("button", { name: /^(Another list|Send again)$/ }).click();
  await sheet.getByRole("button", { name: "Drugstore" }).waitFor();
  await sheet.getByRole("button", { name: "Close" }).click();
  await sheet.waitFor({ state: "hidden" });

  await page.getByRole("button", { name: "Week before" }).click();
  await shot("this-week");
  // From Wednesday on, the days gone by are folded
  const earlier = page.getByRole("button", { name: /^Earlier this week/ });
  if (await earlier.isVisible()) {
    await earlier.click();
    await page.waitForTimeout(400);
    await shot("earlier-days");
  }
};
