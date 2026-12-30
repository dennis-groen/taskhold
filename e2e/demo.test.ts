import { expect, test, type Page } from "@playwright/test";

function errorsOn(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

test("a visitor starts the demo and sees a housemate's change arrive", async ({ page }) => {
  const errors = errorsOn(page);
  await page.goto("/");
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveCount(1);

  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/lists/);
  await expect(page.getByRole("complementary", { name: "Demo" })).toBeVisible();
  const groceries = page.getByRole("main").getByRole("link", { name: /^Groceries/ });
  const count = groceries.getByText(/^\d+ to get$/);
  const toGet = Number.parseInt((await count.textContent()) ?? "", 10);
  expect(toGet).toBeGreaterThan(0);

  await page.getByRole("button", { name: "Housemate's turn" }).click();
  await expect(page.getByText("Noor ticked Oat milk")).toBeVisible();
  await expect(count).toHaveText(`${toGet - 1} to get`);

  const nav = page.getByRole("navigation", { name: "Main" });
  for (const [label, url] of [
    [/^Chores/, /\/chores/],
    [/^Meals/, /\/meals/],
    [/^To-dos/, /\/personal/],
    [/^Household/, /\/household/],
    [/^Shopping/, /\/lists/],
  ] as const) {
    await nav.getByRole("link", { name: label }).click();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole("main")).toBeVisible();
  }

  await expect
    .poll(() =>
      page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state),
    )
    .toBe("activated");

  expect(errors).toEqual([]);
});
