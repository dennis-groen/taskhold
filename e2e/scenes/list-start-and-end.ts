import type { Scene } from "../scenes.ts";

export const listStartAndEnd: Scene = async (page, { shot }) => {
  await page.goto("/lists");
  await page.getByRole("main").getByRole("button", { name: "New list" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("textbox", { name: "Name" }).fill("Weekend at the lake");
  await page.waitForTimeout(400);
  await shot("naming", { viewport: true });
  await sheet.getByRole("button", { name: "Make list" }).click();
  await page.getByRole("heading", { name: "Weekend at the lake" }).waitFor();
  await page.getByText("What you often get for your other lists.").waitFor();
  await page.waitForTimeout(500);
  await shot("new", { viewport: true });

  await page.getByRole("link", { name: "Lists" }).first().click();
  await page
    .getByRole("main")
    .getByRole("link", { name: /Drugstore/ })
    .click();
  await page.waitForURL(/\/lists\/.+/);
  await page.getByRole("button", { name: "I'm going shopping" }).click();
  await page.getByText("You're out shopping").waitFor();
  const waiting = page.getByRole("checkbox", { checked: false });
  while ((await waiting.count()) > 0) await waiting.first().click();
  await page.getByRole("button", { name: "Done shopping" }).waitFor();
  await page.waitForTimeout(3_200);
  await shot("all-ticked", { viewport: true });
  await page.getByRole("button", { name: "Done shopping" }).click();
  await page.getByText("Shopping done. Nice one.").waitFor();
  await page.waitForTimeout(500);
  await shot("done", { viewport: true });
};
