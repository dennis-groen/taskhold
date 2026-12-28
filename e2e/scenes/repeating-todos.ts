// To-dos that repeat: adding one for every first Monday of the month, ticking it off so it moves to
// its next time, and its sheet before and after, with the form to change it.
import type { Scene } from "../scenes.ts";

export const repeatingTodos: Scene = async (page, { shot }) => {
  const sheet = page.getByRole("dialog");
  const settled = () => page.waitForTimeout(400);
  const close = async () => {
    await page.keyboard.press("Escape");
    await sheet.waitFor({ state: "hidden" });
  };

  await page.goto("/personal");
  await page.getByRole("button", { name: /Send Noor the rent split/ }).waitFor();
  await settled();
  await shot("page");

  await page.getByRole("button", { name: "Jot a to-do" }).first().tap();
  await sheet.getByRole("button", { name: /^Repeat/ }).tap();
  await settled();
  await shot("add-once");
  await sheet.getByRole("button", { name: "On set days" }).tap();
  await sheet.getByRole("button", { name: "Monthly", exact: true }).tap();
  await settled();
  await shot("add-monthly-date");
  await sheet.getByRole("button", { name: "On a weekday" }).tap();
  await sheet.getByLabel("Which one in the month").selectOption({ label: "first" });
  await sheet.getByLabel("Weekday").selectOption({ label: "Monday" });
  await sheet.getByRole("button", { name: "More" }).tap();
  await sheet.getByRole("button", { name: "More" }).tap();
  await settled();
  await shot("add-monthly-weekday");
  // The longest a rule gets
  await sheet.getByLabel("Which one in the month").selectOption({ label: "second" });
  await sheet.getByLabel("Weekday").selectOption({ label: "Wednesday" });
  await sheet.getByLabel("Every how many months").fill("12");
  await settled();
  await shot("add-longest-rule");
  await sheet.getByLabel("Which one in the month").selectOption({ label: "first" });
  await sheet.getByLabel("Weekday").selectOption({ label: "Monday" });
  await sheet.getByLabel("Every how many months").fill("3");
  await sheet.getByRole("button", { name: /^Due/ }).tap();
  await settled();
  await shot("add-first-due");
  await close();

  await page.getByRole("button", { name: /Send Noor the rent split/ }).tap();
  await settled();
  await shot("sheet");
  await sheet.getByRole("button", { name: "Change Send Noor the rent split" }).tap();
  await settled();
  await shot("change");
  await sheet.getByRole("button", { name: /^Repeat/ }).tap();
  await sheet.getByRole("button", { name: "Once", exact: true }).tap();
  await settled();
  await shot("change-once");
  await close();

  await page.getByRole("checkbox", { name: /Send Noor the rent split/ }).tap();
  await page.getByText("Send Noor the rent split is done").waitFor();
  await shot("ticked");
  await page.goto("/personal");
  await page.getByRole("button", { name: /Send Noor the rent split/ }).tap();
  await sheet.getByText("Done today").waitFor();
  await settled();
  await shot("sheet-done");
  await close();

  await page.getByRole("button", { name: /Return the library books/ }).tap();
  await settled();
  await shot("sheet-one-off-late");
};
