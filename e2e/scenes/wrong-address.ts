import type { Scene } from "../scenes.ts";

export const wrongAddress: Scene = async (page, { shot }) => {
  await page.goto("/household/nope");
  await page.getByRole("heading", { name: "This page isn't here" }).waitFor();
  await shot("household");

  await page.goto("/nope");
  await page.getByRole("heading", { name: "This page isn't here" }).waitFor();
  if ((await page.locator("[data-add-bar]").count()) > 0)
    throw new Error("A wrong address offers to add something");
  await shot("anywhere");
  await page.getByRole("link", { name: "Go to Today" }).click();
  await page.getByRole("heading", { name: "Today", exact: true }).waitFor();
};
