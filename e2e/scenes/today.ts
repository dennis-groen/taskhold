import type { Scene } from "../scenes.ts";

export const today: Scene = async (page, { shot }) => {
  const main = page.getByRole("main");
  const open = main.getByRole("checkbox", { checked: false });
  await page.goto("/today");
  await open.first().waitFor();
  await shot("first-screen", { viewport: true });

  await open.first().tap();
  await page.waitForTimeout(400);
  await shot("just-ticked", { viewport: true });

  const overdue = main.getByRole("region", { name: "Overdue" });
  const due = main.getByRole("region", { name: "Due today" });
  for (const group of [overdue, due]) {
    while ((await group.getByRole("checkbox", { checked: false }).count()) > 0) {
      await group.getByRole("checkbox", { checked: false }).first().tap();
    }
  }
  await due.waitFor({ state: "hidden" });
  await overdue.waitFor({ state: "hidden" });
  await main.getByRole("region", { name: "Coming up" }).waitFor();
  await page.waitForTimeout(600);
  await shot("all-done");

  await main.getByRole("button", { name: /^Done today/ }).tap();
  await page.waitForTimeout(400);
  await shot("done-open");

  await main.getByRole("checkbox", { checked: true }).first().tap();
  await page.waitForTimeout(400);
  await shot("taken-back");

  await page.goto("/household/appearance");
  await page.getByRole("radio", { name: "Left-handed" }).tap();
  await page.goto("/today");
  await open.first().waitFor();
  await shot("left-handed");
};
