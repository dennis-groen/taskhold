import { expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { CATEGORIES } from "@taskhold/core/features/shopping/categories.ts";
import { AisleOrderSheet } from "./AisleOrderSheet.tsx";
import "@/styles/globals.css";

it("keeps focus on the moved aisle, on a button that still works at the end of the list", async () => {
  const [first, second, third] = CATEGORIES;
  const screen = await render(
    <AisleOrderSheet
      open
      onOpenChange={() => {}}
      listName="Groceries"
      order={CATEGORIES}
      waiting={new Map()}
      onSave={() => {}}
    />,
  );
  const button = (name: string) => screen.getByRole("button", { name, exact: true });

  await button(`Move ${third} up`).click();
  await expect.element(button(`Move ${third} up`)).toHaveFocus();
  await expect.element(screen.getByText(`${third}, 2 of ${CATEGORIES.length}`)).toBeInTheDocument();

  await button(`Move ${third} up`).click();
  await expect.element(button(`Move ${third} up`)).toBeDisabled();
  await expect.element(button(`Move ${third} down`)).toHaveFocus();
  await expect.element(button(`Move ${first} up`)).toBeEnabled();
  await expect.element(button(`Move ${second} up`)).toBeEnabled();
});
