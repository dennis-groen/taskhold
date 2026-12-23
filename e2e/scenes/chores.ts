// Chores and to-dos beyond their pages: a chore's sheet, the form to change it with each tile open,
// the warning before a repeating chore loses its history, a new chore on set days, the Mine
// filter, a to-do's sheet and form, and both pages in the left-handed layout.
import type { Scene } from "../scenes.ts";

export const chores: Scene = async (page, { shot }) => {
  const sheet = page.getByRole("dialog");
  const tile = (name: string) => sheet.getByRole("button", { name: new RegExp(`^${name}`) });
  const settled = () => page.waitForTimeout(400);
  const close = async () => {
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "hidden" });
  };

  await page.goto("/chores");
  await page.getByRole("button", { name: /Water the plants/ }).tap();
  await sheet.getByText("Newest first").waitFor();
  await settled();
  await shot("sheet");

  await sheet.getByRole("button", { name: "Change Water the plants" }).tap();
  await settled();
  await shot("change");
  await tile("Due").tap();
  await settled();
  await shot("change-due");
  await tile("Repeat").tap();
  await settled();
  await shot("change-every");
  await sheet.getByRole("button", { name: "Once", exact: true }).tap();
  await sheet.getByText(/clears its history/).waitFor();
  await settled();
  await shot("change-once");
  await close();

  await page.getByRole("button", { name: /Descale the kettle/ }).tap();
  await sheet.getByText("Done 2 days ago").waitFor();
  await settled();
  await shot("done-sheet");
  await close();

  // Back up, where the dock shows its field; the + it folds into has the same name
  await page.evaluate(() => window.scrollTo(0, 0));
  await settled();
  await page.getByRole("button", { name: "Add a chore" }).first().tap();
  await tile("Repeat").tap();
  await sheet.getByRole("button", { name: "On set days" }).tap();
  await sheet.getByRole("button", { name: "More" }).tap();
  await sheet.getByRole("button", { name: "Friday" }).tap();
  await settled();
  await shot("add-set-days");
  await close();

  await page.getByRole("button", { name: /^Mine/ }).tap();
  await shot("mine");

  await page.goto("/personal");
  await page.getByRole("button", { name: /Renew bike insurance/ }).tap();
  await settled();
  await shot("todo-sheet");
  await sheet.getByRole("button", { name: "Change Renew bike insurance" }).tap();
  await settled();
  await shot("todo-change");

  await page.goto("/personal");
  await page.getByRole("button", { name: /Plan Sam's birthday dinner/ }).tap();
  await sheet.getByRole("button", { name: "Move to chores" }).tap();
  await page.getByText("Moved to Chores").waitFor();
  await settled();
  await shot("todo-moved");

  await page.goto("/household/appearance");
  await page.getByRole("radio", { name: "Left-handed" }).tap();
  await page.goto("/personal");
  await page.getByRole("button", { name: /Renew bike insurance/ }).waitFor();
  await shot("left-handed-todos");
  await page.goto("/chores");
  await page.getByRole("button", { name: /Water the plants/ }).waitFor();
  await shot("left-handed");
};
