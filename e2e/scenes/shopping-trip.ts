// Out shopping on your own trip (docs/features.md, "Going shopping"): the button, a first tick with nobody out
// makes the button ask "Out shopping?", housemates add two things after you left, then everything
// is ticked and "Done shopping" takes over the clear button.
import { expect } from "@playwright/test";

import type { Scene } from "../scenes.ts";

export const shoppingTrip: Scene = async (page, { housemate, shot }) => {
  // Not Groceries, which Noor is out shopping for in the demo
  await page
    .getByRole("main")
    .getByRole("link", { name: /Saturday BBQ/ })
    .click();
  await page.getByRole("button", { name: "I'm going shopping" }).waitFor();
  await shot("going-shopping");
  await page.getByRole("main").getByRole("checkbox", { checked: false }).first().click();
  const ask = page.getByRole("button", { name: "Out shopping? Let everyone know" });
  await ask.waitFor();
  await shot("asks-to-tell");
  await ask.click();
  await page.getByText("You're out shopping").waitFor();

  await housemate("add");
  await housemate("add");
  await page.getByRole("button", { name: "Show the next of 2 new items" }).waitFor();
  await shot("new-since-you-left");

  // Ticking the last open item in an aisle folds the aisle away, so tick from the top each time
  const open = page.getByRole("main").getByRole("checkbox", { checked: false });
  while ((await open.count()) > 0) {
    await open.first().click();
    await page.waitForTimeout(150);
  }
  await expect(page.getByRole("button", { name: "Done shopping" })).toBeVisible();
  await shot("all-ticked");
};
