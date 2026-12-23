import { expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";

import "@/styles/globals.css";

import { AreaHeader } from "./AreaHeader.tsx";

/** How many lines a title takes, and its size, on a phone 360px wide */
async function titleOf(title: string, right?: React.ReactNode) {
  await page.viewport(360, 640);
  await document.fonts.load("820 40px 'Archivo Variable'");
  const screen = await render(
    <div style={{ paddingInline: 16 }}>
      <AreaHeader title={title} right={right} />
    </div>,
  );
  const heading = screen.getByRole("heading").element();
  const words = document.createRange();
  words.selectNodeContents(heading);
  const text = heading.firstElementChild ?? heading;
  const size = Number.parseFloat(getComputedStyle(text).fontSize);
  return { size, lines: Math.round(text.getBoundingClientRect().height / size), heading };
}

it("steps a long word down to stay in one piece", async () => {
  const long = await titleOf("Featherstonehaugh");
  expect(long.lines).toBe(1);
  expect(long.size).toBeLessThan(40);
});

it("keeps an ordinary name at full size", async () => {
  const { size, lines } = await titleOf("The Flat");
  expect({ size, lines }).toEqual({ size: 40, lines: 1 });
});

it("breaks a word only when the smallest size doesn't fit it", async () => {
  const { size, lines } = await titleOf("Llanfairpwllgwyngyllgogerychwyrndrobwll");
  expect(size).toBe(24);
  expect(lines).toBeGreaterThan(1);
});

it("takes the picture away while the folded bar lies over the slab", async () => {
  await page.viewport(360, 640);
  const screen = await render(
    <div style={{ height: 900 }}>
      <AreaHeader title="Meals" scene={<svg data-testid="scene" viewBox="0 0 360 84" />} />
    </div>,
  );
  const picture = screen.getByTestId("scene").element().parentElement;
  const opacity = () => picture && getComputedStyle(picture).opacity;
  expect(opacity()).toBe("1");
  window.scrollTo(0, 80);
  await expect.poll(opacity).toBe("0");
  window.scrollTo(0, 0);
  await expect.poll(opacity).toBe("1");
});

it("keeps what's on the right beside the title on a narrow phone", async () => {
  const { heading } = await titleOf(
    "Chores",
    <div data-testid="right" style={{ width: 141, height: 44 }} />,
  );
  const right = page.getByTestId("right").element().getBoundingClientRect();
  const title = heading.getBoundingClientRect();
  expect(right.left).toBeGreaterThanOrEqual(title.right);
  expect(right.top).toBeLessThan(title.bottom);
});
