import { afterEach, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { AreaHeader, CompactHeader } from "./AreaHeader.tsx";
import "@/styles/globals.css";

const headerBottom = () =>
  document.documentElement.style.getPropertyValue("--compact-header-bottom");

const folded = () => document.querySelector("[data-folded]");

afterEach(() => window.scrollTo(0, 0));

it("shows the small title bar once the big title has scrolled away", async () => {
  await render(
    <div style={{ height: "300vh" }}>
      <AreaHeader title="Chores" />
    </div>,
  );
  expect(folded()).toBeNull();

  window.scrollTo(0, 400);
  await vi.waitFor(() => expect(folded()).not.toBeNull());

  window.scrollTo(0, 0);
  await vi.waitFor(() => expect(folded()).toBeNull());
});

it("says where the compact header ends while it's on the page, as it grows", async () => {
  const screen = await render(<CompactHeader back={null} title="Groceries" />);
  await vi.waitFor(() => expect(Number.parseFloat(headerBottom())).toBeGreaterThan(40));
  const without = Number.parseFloat(headerBottom());

  await screen.rerender(<CompactHeader back={null} title="Groceries" meta="3 to get" />);
  await vi.waitFor(() => expect(Number.parseFloat(headerBottom())).toBeGreaterThan(without));

  await screen.unmount();
  expect(headerBottom()).toBe("");
});
