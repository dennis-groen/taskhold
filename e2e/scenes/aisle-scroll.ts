import type { Page } from "@playwright/test";

import type { Scene } from "../scenes.ts";

export const aisleScroll: Scene = async (page, { firstList, shot }) => {
  if (!firstList) throw new Error("The demo has no list");
  await page.goto(firstList);
  await page.getByRole("main").waitFor();
  const field = page.getByRole("textbox", { name: /^Add to / }).locator("visible=true");
  for (const name of ["Rice", "Lentils", "Crisps", "Biscuits", "Bin bags", "Shampoo"]) {
    await field.fill(name);
    await field.press("Enter");
  }
  await field.blur();

  for (const hand of ["right", "left"] as const) {
    if (hand === "left") {
      await page.goto("/household/appearance");
      await page.getByRole("radio", { name: "Left-handed" }).click();
      await page.goto(firstList);
      await page.getByRole("main").waitFor();
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(`top-${hand}`, { viewport: true });
    await pinDairy(page);
    await expectPinned(page, true);
    await shot(`scrolled-${hand}`, { viewport: true });
  }

  const phone = page.viewportSize() ?? { width: 412, height: 839 };
  await page.setViewportSize({ width: 1280, height: 800 });
  await pinDairy(page);
  await expectPinned(page, true);

  await page.setViewportSize({ width: phone.width, height: 480 });
  await pinDairy(page);
  await expectPinned(page, false);
  await shot("short-left", { viewport: true });
  await page.setViewportSize(phone);
};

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
