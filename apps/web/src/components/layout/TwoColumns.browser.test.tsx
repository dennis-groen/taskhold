import { afterEach, expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";

import "@/styles/globals.css";

import { TwoColumns } from "./TwoColumns.tsx";

afterEach(() => page.viewport(414, 896));

async function columns(width: number, side: string | false) {
  await page.viewport(width, 800);
  const screen = await render(
    <div style={{ maxWidth: "var(--page-max)" }} data-testid="page">
      <TwoColumns main={<p>Today</p>} side={side && <p>{side}</p>} />
    </div>,
  );
  const box = (text: string) => screen.getByText(text).element().getBoundingClientRect();
  return { page: screen.getByTestId("page").element().getBoundingClientRect(), box };
}

it("puts the side beside the main column on a wider page, from 1280px", async () => {
  const { page: wide, box } = await columns(1280, "Upcoming");
  expect(wide.width).toBe(1040);
  expect(box("Upcoming").top).toBe(box("Today").top);
  expect(box("Upcoming").left).toBe(box("Today").right + 16);
});

it("puts the side under the main column when there's no room beside it", async () => {
  const { page: narrow, box } = await columns(1024, "Upcoming");
  expect(narrow.width).toBe(680);
  expect(box("Upcoming").top).toBeGreaterThanOrEqual(box("Today").bottom);
});

it("keeps the narrow page when there's nothing for the side", async () => {
  const { page: narrow, box } = await columns(1280, false);
  expect(narrow.width).toBe(680);
  expect(box("Today").width).toBe(680);
});
