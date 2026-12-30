import type { Page } from "@playwright/test";

import type { Scene } from "../scenes.ts";

export const plainLists: Scene = async (page, { shot }) => {
  await openList(page, "Groceries");
  await shot("groceries");

  await backToLists(page);
  await openList(page, "Hardware store");
  await addItems(page, "Hardware store", ["Outlet cover", "Wall plugs", "2 AA batteries"]);
  await shot("diy");
  await page.getByRole("checkbox", { name: /^Picture hooks/ }).click();
  await page.getByRole("checkbox", { name: /^Wall plugs/ }).click();
  await page.waitForTimeout(3200);
  await shot("diy-ticked");

  await page.getByRole("textbox", { name: "Add to Hardware store" }).fill("10 screws");
  await page.waitForTimeout(300);
  await shot("diy-typing");
  await page.getByRole("textbox", { name: "Add to Hardware store" }).fill("");
  await page.getByRole("textbox", { name: "Add to Hardware store" }).blur();

  await page.getByRole("button", { name: /^Edit AA batteries/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Take photo" }).waitFor();
  await page.waitForTimeout(400);
  await shot("diy-edit");
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).first().click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });

  await page.getByRole("button", { name: "More for Hardware store" }).click();
  await page.getByRole("menu").waitFor();
  await page.waitForTimeout(250);
  await shot("diy-menu");
  const sortInto = page.getByRole("menuitem", { name: "Show in aisles" });
  if ((await sortInto.count()) > 0) {
    await sortInto.click();
    await page.getByText(/shows aisles now/).waitFor();
    await page.waitForTimeout(300);
    await shot("diy-sorted");
    await page.getByRole("button", { name: "More for Hardware store" }).click();
    await page.getByRole("menuitem", { name: "Show A to Z" }).click();
    const toast = page.getByText(/shows A to Z now/);
    await toast.waitFor();
    await toast.waitFor({ state: "hidden", timeout: 12_000 });
  } else {
    await page.keyboard.press("Escape");
  }

  await backToLists(page);
  await openList(page, "Drugstore");
  await shot("drugstore");
  await page.getByRole("button", { name: /^Buy again/ }).click();
  await page.getByRole("dialog").getByText("Bought before").waitFor();
  await page.waitForTimeout(500);
  await shot("drugstore-buy-again");
  await page
    .getByRole("dialog")
    .getByRole("searchbox", { name: "Filter past buys" })
    .fill("cotton buds");
  await page.waitForTimeout(400);
  await shot("drugstore-buy-again-typed");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });

  await backToLists(page);
  await page.getByRole("main").getByRole("button", { name: "New list" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Name" }).fill("Saturday errands");
  await page.getByRole("dialog").getByRole("button", { name: "Make list" }).click();
  await addItems(page, "Saturday errands", [
    "Milk",
    "Bread",
    "Light bulb",
    "Outlet cover",
    "Wall plugs",
    "Birthday card",
  ]);
  await shot("mixed");
};

async function openList(page: Page, name: string) {
  await page
    .getByRole("main")
    .getByRole("link", { name: new RegExp(name) })
    .click();
  await page.waitForURL(/\/lists\/.+/);
  await page.getByRole("textbox", { name: `Add to ${name}` }).waitFor();
  await page.waitForTimeout(300);
}

async function backToLists(page: Page) {
  await page.getByRole("link", { name: "Lists" }).first().click();
  await page.waitForURL(/\/lists$/);
  await page.getByRole("main").getByRole("button", { name: "New list" }).waitFor();
}

async function addItems(page: Page, listName: string, lines: string[]) {
  const field = page.getByRole("textbox", { name: `Add to ${listName}` });
  for (const line of lines) {
    await field.fill(line);
    await field.press("Enter");
    await page.waitForTimeout(120);
  }
  await field.blur();
  await page.waitForTimeout(600);
}
