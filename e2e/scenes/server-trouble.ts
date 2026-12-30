import type { Page } from "@playwright/test";

import type { Scene } from "../scenes.ts";

type Trouble = { on: boolean; refused: number };
declare global {
  interface Window {
    trouble: Trouble;
  }
}

async function failWritesInThePage(page: Page) {
  await page.addInitScript(() => {
    window.trouble = { on: true, refused: 0 };
    const send = window.fetch.bind(window);
    window.fetch = (input, init) => {
      if (!window.trouble.on || init?.method !== "PATCH") return send(input, init);
      window.trouble.refused += 1;
      const error = { code: "INTERNAL_ERROR", message: "Something went wrong." };
      return Promise.resolve(Response.json({ error }, { status: 500 }));
    };
  });
}

export const serverTrouble: Scene = async (page, { firstList, shot }) => {
  if (!firstList) throw new Error("The demo has no list");
  await failWritesInThePage(page);
  await page.clock.install();
  await page.goto(firstList);
  await page.getByRole("main").getByRole("checkbox", { checked: false }).first().click();
  await page.clock.runFor(16_000);
  const row = page.getByRole("button", { name: "Online, 1 change still waiting to sync" });
  await row.waitFor();
  const refused = await page.evaluate(() => window.trouble.refused);
  if (refused < 2) throw new Error(`The tick was sent ${refused} time(s), not again`);
  await shot("waiting", { viewport: true });

  await row.click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("heading", { name: "1 change waiting" }).waitFor();
  await page.clock.runFor(1_000);
  await shot("list", { viewport: true });

  await page.evaluate(() => {
    window.trouble.on = false;
  });
  const saved = page.waitForResponse(
    (response) => response.request().method() === "PATCH" && response.ok(),
  );
  await sheet.getByRole("button", { name: "Try now" }).click();
  await page.clock.runFor(10_500);
  await saved;
};
