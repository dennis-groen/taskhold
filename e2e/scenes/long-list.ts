// A big weekly shop, 40 items over 10 aisles, to measure the page and the first screen at a size
// where density matters most.
import type { Scene } from "../scenes.ts";

const MORE = [
  "carrots",
  "onions",
  "garlic",
  "apples",
  "baguette",
  "croissants",
  "chicken thighs",
  "salmon",
  "mince",
  "butter",
  "yoghurt",
  "mozzarella",
  "rice",
  "olive oil",
  "tinned tomatoes",
  "lentils",
  "frozen berries",
  "fish fingers",
  "crisps",
  "biscuits",
  "orange juice",
  "bin bags",
  "washing up liquid",
  "shampoo",
  "toothpaste",
];

export const longList: Scene = async (page, { firstList, shot }) => {
  if (!firstList) throw new Error("The demo has no list");
  await page.goto(firstList);
  await page.getByRole("main").waitFor();
  const field = page.getByRole("textbox", { name: /^Add to / }).locator("visible=true");
  for (const name of MORE) {
    await field.fill(name);
    await field.press("Enter");
  }
  await field.blur();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(500);
  await shot("page");
  await shot("first-screen", { viewport: true });
};
