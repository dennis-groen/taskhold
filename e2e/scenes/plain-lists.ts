// Lists that aren't for groceries (docs/proposals/plain-lists.md): Groceries keeps its aisles, a DIY
// list shows as one card from A to Z, a mixed list, the ⋯ menu's "Sort into aisles" for when the
// guess is wrong, and the edit sheet and Buy again on a plain list.
import type { Page } from "@playwright/test";

import type { Scene } from "../scenes.ts";

export const plainLists: Scene = async (page, { shot }) => {
  // Groceries: sorted into aisles, as before
  await openList(page, /Groceries/);
  await shot("groceries");

  // The demo's Hardware store, with the rest of a DIY shop added from the dock
  await backToLists(page);
  await openList(page, /Hardware store/);
  await addItems(page, "Hardware store", ["Outlet cover", "Wall plugs", "2 batteries"]);
  await shot("diy");

  await page.getByRole("textbox", { name: "Add to Hardware store" }).fill("10 screws");
  await page.waitForTimeout(300);
  await shot("diy-typing");
  await page.getByRole("textbox", { name: "Add to Hardware store" }).fill("");
  await page.getByRole("textbox", { name: "Add to Hardware store" }).blur();

  // The edit sheet: no Aisle field on a plain list
  await page.getByRole("button", { name: /^Edit Outlet cover/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Take photo" }).waitFor();
  await page.waitForTimeout(400);
  await shot("diy-edit");
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).first().click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });

  // The ⋯ menu, for when the guess is wrong
  await page.getByRole("button", { name: "More for Hardware store" }).click();
  await page.getByRole("menu").waitFor();
  await page.waitForTimeout(250);
  await shot("diy-menu");
  const sortInto = page.getByRole("menuitem", { name: "Sort into aisles" });
  if ((await sortInto.count()) > 0) {
    await sortInto.click();
    await page.getByText(/sorts into aisles/).waitFor();
    await page.waitForTimeout(300);
    await shot("diy-sorted");
    // And back, so the menu offers the other way
    await page.getByRole("button", { name: "More for Hardware store" }).click();
    await page.getByRole("menuitem", { name: "Don't sort into aisles" }).click();
    await page.waitForTimeout(300);
  } else {
    await page.keyboard.press("Escape");
  }

  // A mixed list: a few groceries, a few things for the house
  await backToLists(page);
  await page.getByRole("textbox", { name: "New list" }).fill("Saturday errands");
  await page.getByRole("textbox", { name: "New list" }).press("Enter");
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

async function openList(page: Page, name: RegExp) {
  await page.getByRole("main").getByRole("link", { name }).click();
  await page.getByRole("button", { name: /^More for/ }).waitFor();
  await page.waitForTimeout(300);
}

async function backToLists(page: Page) {
  await page.getByRole("link", { name: "Lists" }).first().click();
  await page.getByRole("textbox", { name: "New list" }).waitFor();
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
