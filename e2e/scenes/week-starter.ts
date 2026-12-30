import type { Scene } from "../scenes.ts";

export const weekStarter: Scene = async (page, { shot }) => {
  await page.getByRole("link", { name: "Meals" }).first().click();
  await page.getByRole("button", { name: "Week after" }).click();
  const starter = page.getByRole("region", { name: "Plan the week" });
  await starter.waitFor();
  await shot("empty");

  for (let tap = 0; tap < 2; tap += 1) {
    await starter.getByRole("button").first().click();
    await page.waitForTimeout(250);
  }
  const focused = await page.evaluate(
    () =>
      document.activeElement?.closest("section")?.querySelector("h2")?.textContent ===
      "Plan the week",
  );
  if (!focused) throw new Error("Focus left the week starter's chips");
  await shot("filling");

  while (await starter.isVisible()) {
    await starter.getByRole("button").first().click();
    await page.waitForTimeout(250);
  }
  const onDay = await page.evaluate(() => document.activeElement?.hasAttribute("data-day"));
  if (!onDay) throw new Error("Focus didn't move to a day when the week starter closed");
};
