// Noor ticks something on Groceries while you have it open. Their tick stays in place, crossed out
// with their name, then folds away into In cart, so nothing moves under your thumb mid-tap. Fails if
// a fold above the view moves what you're looking at.
import type { Scene } from "../scenes.ts";

export const housemateTicks: Scene = async (page, { firstList, housemate, shot }) => {
  if (!firstList) throw new Error("The demo has no list");
  await page.goto(firstList);
  await page.getByRole("main").waitFor();
  const { item } = await housemate();
  await page.getByRole("checkbox", { name: item, checked: true }).waitFor();
  await shot("held-in-place", { viewport: true });
  await page.waitForTimeout(3_500);
  await shot("folded-into-cart", { viewport: true });

  // Scrolled down to the last aisle, Noor ticks something you've already passed: what you're
  // looking at mustn't move when it folds away above you
  // A longer list, so Produce (where Noor ticks next) can be scrolled out of view above
  const field = page.getByRole("textbox", { name: /^Add to / }).locator("visible=true");
  for (const name of [
    "rice",
    "lentils",
    "crisps",
    "biscuits",
    "bin bags",
    "shampoo",
    "toothpaste",
  ]) {
    await field.fill(name);
    await field.press("Enter");
  }
  await field.blur();
  // Without Chromium's scroll anchoring, as on iOS Safari, which has none
  await page.evaluate(() => {
    document.documentElement.style.overflowAnchor = "none";
    document.body.style.overflowAnchor = "none";
    // Dairy & Eggs at the top, Produce above the view
    const dairy = [...document.querySelectorAll("main h2")].find((h) =>
      h.textContent?.startsWith("Dairy"),
    );
    window.scrollTo(0, (dairy?.getBoundingClientRect().top ?? 0) + window.scrollY);
    // The open row nearest the middle of the screen, to watch
    const rows = [...document.querySelectorAll<HTMLElement>("main li[data-item-id]")];
    const middle = window.innerHeight / 2;
    const nearest = rows.toSorted(
      (a, b) =>
        Math.abs(a.getBoundingClientRect().top - middle) -
        Math.abs(b.getBoundingClientRect().top - middle),
    )[0];
    nearest?.setAttribute("data-probe", "");
  });
  const last = page.locator("li[data-probe]");
  const before = await last.boundingBox();
  const ticked = await housemate();
  await page.getByRole("checkbox", { name: ticked.item, checked: true }).waitFor();
  await page.waitForTimeout(3_500);
  const after = await last.boundingBox();
  if (!before || !after || Math.abs(before.y - after.y) > 1)
    throw new Error(`A fold above the view moved the list: ${before?.y} → ${after?.y}`);
  await shot("folded-above-view", { viewport: true });
};
