// Adding from the dock: on the overview to the list picked in the field, with a typed name that's a
// list's own offering to open it and a new list named twice, then on Groceries what's there already,
// several things at once, and an item whose aisle is out of sight.
import type { Scene } from "../scenes.ts";

export const dockTyping: Scene = async (page, { firstList, shot }) => {
  if (!firstList) throw new Error("The demo has no list");
  const field = page.getByRole("textbox", { name: "Add to Groceries" });
  const settle = () => page.waitForTimeout(400);
  await page.goto("/lists");
  await field.waitFor();
  await settle();
  await shot("overview", { viewport: true });

  await field.fill("Birthday party for Noor");
  await settle();
  await shot("overview-typing", { viewport: true });
  await field.fill("drugstore");
  await page.getByRole("button", { name: "Open the list Drugstore" }).waitFor();
  await settle();
  await shot("overview-list-name", { viewport: true });
  await field.fill("Shampoo");
  await field.press("Enter");
  await page.getByText("Added Shampoo to Groceries").waitFor();
  await settle();
  await shot("overview-added", { viewport: true });

  await field.blur();
  await page.getByRole("button", { name: /change the list to add to/ }).click();
  await page.getByRole("menu").waitFor();
  await settle();
  await shot("overview-picker", { viewport: true });
  await page.getByRole("menuitemradio", { name: "Drugstore" }).click();
  await page.getByRole("textbox", { name: "Add to Drugstore" }).waitFor();

  await page.getByRole("main").getByRole("button", { name: "New list" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("textbox", { name: "Name" }).fill("groceries");
  await sheet.getByRole("button", { name: "Open Groceries" }).waitFor();
  await settle();
  await shot("new-list-taken", { viewport: true });
  await sheet.getByRole("button", { name: "Open Groceries" }).click();
  await page.waitForURL(/\/lists\/.+/);
  await sheet.waitFor({ state: "hidden" });

  await field.fill("mil");
  await settle();
  await shot("list-already-there", { viewport: true });
  await field.fill("olive oil, 6 lemons, 1,5 kg potatoes");
  await settle();
  await shot("list-several", { viewport: true });
  // Its aisle is at the foot of the list, under the dock
  await field.fill("Toothpaste");
  await field.press("Enter");
  await page.getByText("Added Toothpaste to Personal care").waitFor();
  await settle();
  await shot("list-added-out-of-sight", { viewport: true });
  await page.getByRole("button", { name: "Show", exact: true }).click();
  await page.waitForTimeout(900);
  await shot("list-shown", { viewport: true });
};
