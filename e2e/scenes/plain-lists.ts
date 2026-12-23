// Lists that aren't for groceries (docs/proposals/plain-lists.md): Groceries keeps its aisles, a DIY
// list shows as one card from A to Z, a mixed list, the ⋯ menu's "Show in aisles" for when the
// guess is wrong, the edit sheet on a plain list, and the Drugstore's Buy again in one card.
import type { Page } from "@playwright/test";

import type { Scene } from "../scenes.ts";

export const plainLists: Scene = async (page, { shot }) => {
  // Groceries: sorted into aisles, as before
  await openList(page, "Groceries");
  await shot("groceries");

  // The demo's Hardware store, with the rest of a DIY shop added from the dock
  await backToLists(page);
  await openList(page, "Hardware store");
  await addItems(page, "Hardware store", ["Outlet cover", "Wall plugs", "2 AA batteries"]);
  await shot("diy");
  // Ticked rows sink to the foot of the one card
  await page.getByRole("checkbox", { name: /^Picture hooks/ }).click();
  await page.getByRole("checkbox", { name: /^Wall plugs/ }).click();
  await page.waitForTimeout(3200);
  await shot("diy-ticked");

  await page.getByRole("textbox", { name: "Add to Hardware store" }).fill("10 screws");
  await page.waitForTimeout(300);
  await shot("diy-typing");
  await page.getByRole("textbox", { name: "Add to Hardware store" }).fill("");
  await page.getByRole("textbox", { name: "Add to Hardware store" }).blur();

  // The edit sheet: no Aisle field on a plain list
  await page.getByRole("button", { name: /^Edit AA batteries/ }).click();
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
  const sortInto = page.getByRole("menuitem", { name: "Show in aisles" });
  if ((await sortInto.count()) > 0) {
    await sortInto.click();
    await page.getByText(/shows aisles now/).waitFor();
    await page.waitForTimeout(300);
    await shot("diy-sorted");
    // And back, so the menu offers the other way
    await page.getByRole("button", { name: "More for Hardware store" }).click();
    await page.getByRole("menuitem", { name: "Show A to Z" }).click();
    // Let its toast go, so it isn't over the next shots
    const toast = page.getByText(/shows A to Z now/);
    await toast.waitFor();
    await toast.waitFor({ state: "hidden", timeout: 12_000 });
  } else {
    await page.keyboard.press("Escape");
  }

  // The Drugstore: plain too, and Buy again's past buys in one card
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

  // A mixed list: a few groceries, a few things for the house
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
