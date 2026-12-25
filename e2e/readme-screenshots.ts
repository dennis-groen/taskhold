// `pnpm screenshots --readme`: retakes the README's screenshots in docs/screenshots, each as tall as
// a phone. They're saved as WebP, which Chromium encodes itself, because git keeps every retake
// forever. A new one also needs its <img> in README.md; test/screenshots.test.ts checks they match.
import { writeFileSync } from "node:fs";
import path from "node:path";

import type { Page } from "@playwright/test";

import { pagesToOpen } from "./pages.ts";

type Shot = {
  name: string;
  path: string;
  dark?: true;
  /** Sets the page up before it's captured */
  prepare?: (page: Page) => Promise<void>;
};

const SHOTS: Shot[] = [
  { name: "lists", path: "/lists" },
  { name: "list", path: "/lists/:first" },
  { name: "chores", path: "/chores" },
  { name: "meals", path: "/meals", prepare: unfoldEarlierDays },
  { name: "todos", path: "/personal" },
  { name: "household", path: "/household" },
  { name: "house-info", path: "/household/info" },
  { name: "chores-dark", path: "/chores", dark: true },
];

const QUALITY = 0.85;

/** Later in the week, Meals folds the days gone by, which would leave the screenshot half empty */
async function unfoldEarlierDays(page: Page) {
  const earlier = page.getByRole("button", { name: /Earlier this week/ });
  if (await earlier.isVisible()) await earlier.click();
}

/** Re-encodes a PNG as WebP on a blank page, where the app's Content Security Policy doesn't apply */
async function toWebp(blank: Page, png: Buffer): Promise<Buffer> {
  const dataUrl = await blank.evaluate(
    async ([source, quality]) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      canvas.getContext("2d")?.drawImage(image, 0, 0);
      return canvas.toDataURL("image/webp", quality);
    },
    [`data:image/png;base64,${png.toString("base64")}`, QUALITY] as const,
  );
  const [type, base64 = ""] = dataUrl.split(",");
  if (type !== "data:image/webp;base64") throw new Error("This browser can't encode WebP");
  return Buffer.from(base64, "base64");
}

/** Takes each of the README's screenshots in the signed-in page and returns the files it wrote */
export async function readmeScreenshots(
  page: Page,
  firstList: string | null,
  out: string,
): Promise<string[]> {
  const blank = await page.context().newPage();
  const files: string[] = [];
  for (const shot of SHOTS) {
    await page.emulateMedia({ colorScheme: shot.dark ? "dark" : "light" });
    const [pagePath = shot.path] = pagesToOpen([shot.path], firstList);
    await page.goto(pagePath);
    await page.getByRole("main").waitFor();
    await page.waitForLoadState("networkidle");
    await shot.prepare?.(page);
    await page.evaluate(() => document.fonts.ready);
    // Entrance animations, and the days unfolding
    await page.waitForTimeout(800);
    const file = path.join(out, `${shot.name}.webp`);
    writeFileSync(file, await toWebp(blank, await page.screenshot({ animations: "disabled" })));
    files.push(file);
  }
  await blank.close();
  return files;
}
