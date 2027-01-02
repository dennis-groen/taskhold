import { expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { BuyAgainChips } from "./BuyAgainChips.tsx";
import "@/styles/globals.css";

const chips = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    name: `Something long ${index}`,
    added: false,
    quantity: null,
  }));

const row = (count: number) => (
  <div style={{ width: 300 }}>
    <BuyAgainChips chips={chips(count)} onTap={() => {}} label="Buy again" />
  </div>
);

it("fades the side that has more chips, as they scroll, come and go", async () => {
  const screen = await render(row(1));
  const list = screen.getByRole("list", { name: "Buy again" });
  const fades = () => getComputedStyle(list.element()).maskImage;
  await expect.element(list).toBeVisible();
  expect(fades()).toBe("none");

  await screen.rerender(row(8));
  await vi.waitFor(() => expect(fades()).toMatch(/^linear-gradient\(to right, rgb\(0, 0, 0\)/));

  list.element().scrollLeft = list.element().scrollWidth;
  await vi.waitFor(() => expect(fades()).toMatch(/^linear-gradient\(to right, rgba\(0, 0, 0, 0\)/));

  await screen.rerender(row(0));
  await screen.rerender(row(1));
  await vi.waitFor(() => expect(fades()).toBe("none"));
});
