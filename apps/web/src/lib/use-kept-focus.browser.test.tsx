import { useRef, useState } from "react";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { useKeptFocus } from "./use-kept-focus.ts";

const rows = (ids: string[]) =>
  ids.map((id) => (
    <li key={id} data-item-id={id}>
      <input type="checkbox" aria-label={id} />
    </li>
  ));

// A list in two zones, as the shopping page has them (the aisles card and In cart), whose rows can
// be moved or removed from outside
function Lists({
  initial,
  cartOpen = false,
}: {
  initial: { list: string[]; cart: string[] };
  /** In cart is folded by default, with its rows out of reach */
  cartOpen?: boolean;
}) {
  const [state, setState] = useState(initial);
  const root = useRef<HTMLDivElement>(null);
  useKeptFocus(root, (page) => page.querySelector<HTMLElement>("[data-in-cart-trigger]"));
  const move = (id: string, to: "list" | "cart" | null) =>
    setState(({ list, cart }) => ({
      list: [...list.filter((each) => each !== id), ...(to === "list" ? [id] : [])],
      cart: [...cart.filter((each) => each !== id), ...(to === "cart" ? [id] : [])],
    }));
  return (
    <>
      <div ref={root}>
        {state.list.length > 0 && <ul data-focus-zone>{rows(state.list)}</ul>}
        <button type="button" data-in-cart-trigger>
          In cart
        </button>
        <div inert={!cartOpen}>
          {state.cart.length > 0 && <ul data-focus-zone>{rows(state.cart)}</ul>}
        </div>
      </div>
      {/* Outside the list, as a housemate's change or the settle timer would be */}
      <button type="button" onClick={() => move("milk", "cart")}>
        milk to cart
      </button>
      <button type="button" onClick={() => move("eggs", "cart")}>
        eggs to cart
      </button>
      <button type="button" onClick={() => move("eggs", "list")}>
        eggs back
      </button>
      <button type="button" onClick={() => move("milk", null)}>
        remove milk
      </button>
    </>
  );
}

/** Focuses a row's tick, then makes the change from outside without moving focus */
async function focusThen(screen: Awaited<ReturnType<typeof render>>, row: string, change: string) {
  const tick = screen.getByRole("checkbox", { name: row }).element();
  const button = screen.getByRole("button", { name: change }).element();
  if (!(tick instanceof HTMLElement) || !(button instanceof HTMLElement)) throw new Error("No row");
  tick.focus();
  button.click();
}

describe("useKeptFocus", () => {
  it("moves focus to the next row's tick when the focused row folds into the cart", async () => {
    const screen = await render(<Lists initial={{ list: ["milk", "bread", "eggs"], cart: [] }} />);
    await focusThen(screen, "milk", "milk to cart");
    await expect.element(screen.getByRole("checkbox", { name: "bread" })).toHaveFocus();
  });

  it("moves to the previous row when the last one goes", async () => {
    const screen = await render(<Lists initial={{ list: ["bread", "milk"], cart: [] }} />);
    await focusThen(screen, "milk", "milk to cart");
    await expect.element(screen.getByRole("checkbox", { name: "bread" })).toHaveFocus();
  });

  it("moves to In cart's button when the aisles card empties", async () => {
    const screen = await render(<Lists initial={{ list: ["milk"], cart: [] }} />);
    await focusThen(screen, "milk", "milk to cart");
    await expect.element(screen.getByRole("button", { name: "In cart" })).toHaveFocus();
  });

  it("follows an item unticked out of an emptied cart back to its aisle", async () => {
    const screen = await render(<Lists initial={{ list: ["bread"], cart: ["eggs"] }} cartOpen />);
    await focusThen(screen, "eggs", "eggs back");
    await expect.element(screen.getByRole("checkbox", { name: "eggs" })).toHaveFocus();
  });

  it("moves on when a housemate removes the focused row", async () => {
    const screen = await render(<Lists initial={{ list: ["milk", "bread"], cart: [] }} />);
    await focusThen(screen, "milk", "remove milk");
    await expect.element(screen.getByRole("checkbox", { name: "bread" })).toHaveFocus();
  });

  it("leaves focus alone when the focused row stays", async () => {
    const screen = await render(<Lists initial={{ list: ["milk", "eggs"], cart: [] }} />);
    await focusThen(screen, "milk", "eggs to cart");
    await expect.element(screen.getByRole("checkbox", { name: "milk" })).toHaveFocus();
  });
});
