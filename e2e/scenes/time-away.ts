// Going away (GLOSSARY.md: Away): the Away page with nothing planned, the sheet that plans time
// away with Noor, the trip under way and its row on Household, the Chores page with its banner
// and held chores, a held chore's sheet, and the sheet to change it or come home early.
import type { Scene } from "../scenes.ts";

export const timeAway: Scene = async (page, { shot }) => {
  const day = (days: number) =>
    page.evaluate((add) => Temporal.Now.plainDateISO().add({ days: add }).toString(), days);

  await page.goto("/household");
  await page.getByRole("link", { name: "Away" }).click();
  await page.getByRole("heading", { name: "Going away?" }).waitFor();
  await shot("nothing-planned");

  await page.getByRole("button", { name: "Plan time away" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("First day away").fill(await day(0));
  await sheet.getByLabel("Last day away").fill(await day(12));
  await sheet.getByRole("button", { name: "Noor" }).click();
  await sheet.getByText("Home again").waitFor();
  await page.waitForTimeout(400);
  await shot("plan-sheet");

  await sheet.getByRole("button", { name: "Plan time away" }).click();
  await sheet.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: /You and Noor are away/ }).waitFor();
  await shot("planned");

  await page.goto("/household");
  await page.getByRole("link", { name: "Away" }).waitFor();
  await shot("household-row");

  await page.goto("/chores");
  await page.getByRole("link", { name: /You and Noor are away/ }).waitFor();
  await page
    .getByText(/Waits until/)
    .first()
    .waitFor();
  await shot("chores");

  await page.getByRole("button", { name: /Hoover the living room/ }).click();
  await page
    .getByRole("dialog")
    .getByText(/Anyone at home can still do it/)
    .waitFor();
  await page.waitForTimeout(400);
  await shot("held-chore");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });

  await page.getByRole("link", { name: /You and Noor are away/ }).click();
  await page.getByRole("button", { name: /You and Noor are away/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "I'm home" }).waitFor();
  await page.waitForTimeout(400);
  await shot("change-sheet");
};
