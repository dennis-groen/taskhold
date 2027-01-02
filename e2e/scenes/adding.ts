import type { Scene } from "../scenes.ts";

export const adding: Scene = async (page, { shot }) => {
  const sheet = page.getByRole("dialog");
  const settled = () => page.waitForTimeout(500);
  const look = async (name: string) => {
    await settled();
    await shot(name, { viewport: true });
  };
  const button = (name: string | RegExp) => sheet.getByRole("button", { name });

  await page.goto("/today");
  await page.getByRole("button", { name: "Add an item, chore or to-do" }).first().tap();
  await look("item");

  await sheet.getByRole("textbox", { name: "Item" }).fill("2 dishwasher tablets");
  await page.keyboard.press("Enter");
  await sheet.getByText("dishwasher tablets · 2 added", { exact: true }).waitFor();
  await look("item-added");
  await sheet.getByRole("textbox", { name: "Item" }).fill("dishwasher tablets");
  await look("item-on-the-list");
  await page.waitForTimeout(500);
  await page.keyboard.press("Enter");
  await button("Make it 3").waitFor();
  await look("item-twice");
  await button("Make it 3").tap();
  await sheet.getByText("dishwasher tablets · 3", { exact: true }).waitFor();

  await sheet
    .getByRole("textbox", { name: "Item" })
    .fill("3 leeks, 8 dishwasher tablets, a birthday card");
  await look("item-several");
  await page.keyboard.press("Enter");
  await sheet.getByText("2 items added, dishwasher tablets still 3", { exact: true }).waitFor();
  await look("item-several-added");

  await sheet.getByRole("textbox", { name: "Item" }).fill("Birthday candles");
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state: "hidden" });
  await look("kept");

  await page.getByRole("button", { name: /Birthday candles/ }).tap();
  await button("Chore").tap();
  await look("chore");
  await button(/^Repeat/).tap();
  await button("On set days").tap();
  await look("chore-repeat");
  await button("To-do").tap();
  await look("todo");
  await button(/^Due/).tap();
  await look("todo-due");
  await button("Tomorrow").tap();
  await button("Add to-do").tap();
  await sheet.waitFor({ state: "hidden" });
  await page.getByText("Added to To-dos").waitFor();
  await look("added-elsewhere");
};
