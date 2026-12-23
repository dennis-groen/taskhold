// Addresses that aren't pages: each says so inside the household's frame, with a way on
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
  await page.getByRole("link", { name: "Go to Shopping" }).click();
  await page.getByRole("heading", { name: "Shopping" }).waitFor();
};
