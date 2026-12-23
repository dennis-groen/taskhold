import { expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

// Laid out as in the app: where a tap lands depends on it
import "@/styles/globals.css";

import { ShopWeekSheet, type ShopItem } from "./ShopWeekSheet.tsx";

const groceries = { id: "groceries", name: "Groceries" };
const thing = (name: string, fields: Partial<ShopItem> = {}): ShopItem => ({
  key: name,
  name,
  amount: null,
  meals: "Lasagne",
  there: false,
  tickedOff: null,
  mismatch: null,
  ...fields,
});

it("leaves out what's tapped anywhere on its row, and never sends what the list has", async () => {
  const onSend = vi.fn<(keys: ReadonlySet<string>) => void>();
  const screen = await render(
    <ShopWeekSheet
      open
      visit={1}
      title="Shop for this week"
      onClose={vi.fn()}
      lists={[groceries]}
      list={groceries}
      onList={vi.fn()}
      items={[
        thing("Passata"),
        thing("Mozzarella"),
        thing("Onions", { there: true, mismatch: { listed: "1", needed: "3" } }),
      ]}
      onSend={onSend}
    />,
  );
  await expect.element(screen.getByText("1 on the list, 3 needed")).toBeVisible();

  await screen.getByText("Passata").click();
  await expect.element(screen.getByRole("checkbox", { name: /^Passata/ })).not.toBeChecked();
  await screen.getByRole("button", { name: "Add 1 to Groceries" }).click();

  expect(onSend).toHaveBeenCalledExactlyOnceWith(new Set(["Mozzarella"]));
});

it("leaves what's in the cart alone unless it's tapped", async () => {
  const onSend = vi.fn<(keys: ReadonlySet<string>) => void>();
  const screen = await render(
    <ShopWeekSheet
      open
      visit={1}
      title="Shop for this week"
      onClose={vi.fn()}
      lists={[groceries]}
      list={groceries}
      onList={vi.fn()}
      items={[thing("Passata", { tickedOff: { amount: "2" } })]}
      onSend={onSend}
    />,
  );
  await expect.element(screen.getByRole("checkbox", { name: /^Passata/ })).not.toBeChecked();
  await expect
    .element(screen.getByRole("button", { name: "Everything's in the cart" }))
    .toBeDisabled();

  await screen.getByText("Passata").click();
  await expect.element(screen.getByText("In the cart, goes back on with 2")).toBeVisible();
  await screen.getByRole("button", { name: "Add 1 to Groceries" }).click();
  expect(onSend).toHaveBeenCalledExactlyOnceWith(new Set(["Passata"]));
});
