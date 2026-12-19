// A photo on a shopping item (docs/proposals/item-photos.md): the edit sheet's Photo with nothing
// yet, a photo taken of the light bulb's fitting, the list with the camera after the item's name,
// the photo full screen, as it opens in the shop, and taking it off again, with Undo in the sheet.
import type { Page } from "@playwright/test";

import type { Scene } from "../scenes.ts";

export const itemPhoto: Scene = async (page, { shot }) => {
  await page
    .getByRole("main")
    .getByRole("link", { name: /Hardware store/ })
    .click();
  await page.getByRole("button", { name: /^Edit Light bulbs/ }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Take photo" }).waitFor();
  await page.waitForTimeout(400);
  await shot("sheet-no-photo");

  // What the camera hands back: a photo of the bulb's fitting, as a JPEG
  await sheet.locator('input[type="file"][capture]').setInputFiles({
    name: "IMG_2041.jpg",
    mimeType: "image/jpeg",
    buffer: await bulbPhoto(page),
  });
  await sheet
    .getByRole("button", { name: "Show the photo of Light bulbs" })
    .locator("img")
    .waitFor();
  await page.waitForTimeout(300);
  await shot("sheet-with-photo");

  await sheet.getByRole("button", { name: "Close" }).first().click();
  await sheet.waitFor({ state: "hidden" });
  const mark = page.getByRole("button", { name: "Photo of Light bulbs" });
  await mark.waitFor();
  await shot("list");

  await mark.click();
  await page.getByRole("dialog").getByRole("img", { name: "Light bulbs" }).waitFor();
  await page.waitForTimeout(500);
  await shot("full-screen");

  // Taking it off says so in the sheet, with Undo there rather than in a toast over Save
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await page.getByRole("button", { name: /^Edit Light bulbs/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove photo" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Undo removing the photo" }).waitFor();
  await page.waitForTimeout(400);
  await shot("removed");
};

/** A 1600×1200 photo of a bulb's screw fitting, drawn in the page and encoded as a JPEG */
async function bulbPhoto(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1600;
    canvas.height = 1200;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No 2D canvas");
    const wall = ctx.createLinearGradient(0, 0, 1600, 1200);
    wall.addColorStop(0, "#d9d2c5");
    wall.addColorStop(1, "#b9b0a1");
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, 1600, 1200);
    // The glass
    const glass = ctx.createRadialGradient(760, 380, 40, 800, 440, 330);
    glass.addColorStop(0, "#fffdf3");
    glass.addColorStop(1, "#efe6cf");
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.arc(800, 440, 320, Math.PI * 0.8, Math.PI * 2.2);
    ctx.lineTo(930, 790);
    ctx.lineTo(670, 790);
    ctx.closePath();
    ctx.fill();
    // The screw base, with its threads
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? "#8d8f93" : "#c3c5c9";
      ctx.fillRect(675, 790 + i * 40, 250, 40);
    }
    ctx.fillStyle = "#3b3d42";
    ctx.beginPath();
    ctx.ellipse(800, 1050, 60, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#4a3f2f";
    ctx.font = "bold 120px sans-serif";
    ctx.fillText("E27", 1080, 900);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.92),
    );
    if (!blob) throw new Error("Couldn't encode the photo");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = "";
    for (const byte of bytes) text += String.fromCharCode(byte);
    return btoa(text);
  });
  return Buffer.from(base64, "base64");
}
