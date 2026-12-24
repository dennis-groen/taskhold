// Groceries at phone height, at the top and scrolled so Dairy & Eggs' label is pinned under the
// header, right- and left-handed; then at desktop width (checked, not shot), and on a short viewport
// where labels don't stick. Fails unless the label sits where it should.
import type { Page } from "@playwright/test";

import type { Scene } from "../scenes.ts";

export const aisleScroll: Scene = async (page, { firstList, shot }) => {
  if (!firstList) throw new Error("The demo has no list");
  await page.goto(firstList);
  await page.getByRole("main").waitFor();
  // A longer list, so a middle aisle can be scrolled up to the header
  const field = page.getByRole("textbox", { name: /^Add to / }).locator("visible=true");
  for (const name of ["Rice", "Lentils", "Crisps", "Biscuits", "Bin bags", "Shampoo"]) {
    await field.fill(name);
    await field.press("Enter");
  }
  await field.blur();

  for (const hand of ["right", "left"] as const) {
    if (hand === "left") {
      // Through the setting, as a person would (Household › Appearance)
      await page.goto("/household/appearance");
      await page.getByRole("radio", { name: "Left-handed" }).click();
      await page.goto(firstList);
      await page.getByRole("main").waitFor();
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(`top-${hand}`, { viewport: true });
    await pinDairy(page);
    // Checked before the shot: with --tap-targets, measuring scrolls back to the top
    await expectPinned(page, true);
    await shot(`scrolled-${hand}`, { viewport: true });
  }

  // Desktop width: the header floats 1rem down, and the label pins under it there
  const phone = page.viewportSize() ?? { width: 412, height: 839 };
  await page.setViewportSize({ width: 1280, height: 800 });
  await pinDairy(page);
  // No shot here: --tap-targets measures shots, and its 44px rule is for phones (a desktop's
  // sidebar links are mouse targets).
  await expectPinned(page, true);

  // Landscape, big text or zoom: too little height to give any to a pinned label
  await page.setViewportSize({ width: phone.width, height: 480 });
  await pinDairy(page);
  await expectPinned(page, false);
  await shot("short-left", { viewport: true });
  await page.setViewportSize(phone);
};

/** Dairy & Eggs' label up under the header, its first row scrolled beneath it */
async function pinDairy(page: Page) {
  await page.evaluate(() => {
    const label = [...document.querySelectorAll("main h2")].find((h) =>
      h.textContent?.startsWith("Dairy"),
    );
    const header = Number.parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue("--compact-header-bottom"),
    );
    if (label) window.scrollTo(0, label.getBoundingClientRect().top + window.scrollY - header + 30);
  });
  await page.waitForTimeout(200);
}

/** Pinned: the label's top is the header's bottom. Not: it scrolled away with its aisle. */
async function expectPinned(page: Page, pinned: boolean) {
  const { labelTop, headerBottom } = await page.evaluate(() => {
    const label = [...document.querySelectorAll("main h2")].find((h) =>
      h.textContent?.startsWith("Dairy"),
    );
    return {
      labelTop: label?.getBoundingClientRect().top,
      headerBottom: document.querySelector("header")?.getBoundingClientRect().bottom,
    };
  });
  if (labelTop === undefined || headerBottom === undefined)
    throw new Error("No Dairy & Eggs label or header to measure");
  const atHeader = Math.abs(labelTop - headerBottom) <= 1;
  if (atHeader !== pinned)
    throw new Error(
      `Dairy & Eggs' label should ${pinned ? "" : "not "}be pinned under the header: its top is ${labelTop}, the header's bottom ${headerBottom}`,
    );
}
