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
  await page.evaluate(() => {
    document.documentElement.style.overflowAnchor = "none";
    document.body.style.overflowAnchor = "none";
    const dairy = [...document.querySelectorAll("main h2")].find((h) =>
      h.textContent?.startsWith("Dairy"),
    );
    window.scrollTo(0, (dairy?.getBoundingClientRect().top ?? 0) + window.scrollY);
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
