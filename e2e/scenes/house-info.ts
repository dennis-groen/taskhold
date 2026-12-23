// House info's answers: a code shown, the QR code for guests with its password asked for, and the
// edit sheet, which says who changed the entry last
import type { Scene } from "../scenes.ts";

export const houseInfo: Scene = async (page, { shot }) => {
  await page.getByRole("link", { name: "Household" }).first().click();
  await page.getByRole("link", { name: /^House info/ }).click();
  await page.getByRole("button", { name: "Show Front door code" }).click();
  await shot("code-shown");

  await page.getByRole("button", { name: /^Show a QR code/ }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Show password" }).click();
  await page.waitForTimeout(400);
  await shot("qr-password");
  await sheet.getByRole("button", { name: "Close" }).click();
  await sheet.waitFor({ state: "hidden" });

  await page.getByRole("button", { name: "Change Front door" }).click();
  await sheet.getByRole("button", { name: "Save changes" }).waitFor();
  await page.waitForTimeout(400);
  await shot("change");
};
