import { useState } from "react";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import type { Category } from "@taskhold/core/features/shopping/categories.ts";
import { AislePicker } from "./AislePicker.tsx";

function Picker() {
  const [aisle, setAisle] = useState<Category>("Dairy & Eggs");
  return <AislePicker aisle={aisle} usual="Dairy & Eggs" note={null} onPick={setAisle} />;
}

describe("AislePicker", () => {
  it("closes on a tap, back on its button, with the aisle picked", async () => {
    const screen = await render(<Picker />);
    const toggle = screen.getByRole("button", { name: /Aisle/ });

    await toggle.click();
    await expect.element(toggle).toHaveAttribute("aria-expanded", "true");
    await expect.element(screen.getByRole("radio", { name: /Dairy/ })).toHaveFocus();

    await screen.getByText("Pantry").click();

    await expect.element(toggle).toHaveAttribute("aria-expanded", "false");
    await expect.element(toggle).toHaveFocus();
    await expect.element(toggle).toHaveAccessibleName("Aisle Pantry");
  });

  it("stays open while arrow keys move the pick along", async () => {
    const screen = await render(<Picker />);
    const toggle = screen.getByRole("button", { name: /Aisle/ });
    await toggle.click();
    await expect.element(screen.getByRole("radio", { name: /Dairy/ })).toHaveFocus();

    await userEvent.keyboard("{ArrowDown}");

    await expect.element(screen.getByRole("radio", { name: /Pantry/ })).toBeChecked();
    await expect.element(toggle).toHaveAttribute("aria-expanded", "true");
  });

  it("closes on a tap on the aisle already chosen", async () => {
    const screen = await render(<Picker />);
    const toggle = screen.getByRole("button", { name: /Aisle/ });
    await toggle.click();

    await screen.getByText("Dairy & Eggs", { exact: true }).last().click();

    await expect.element(toggle).toHaveAttribute("aria-expanded", "false");
    await expect.element(toggle).toHaveAccessibleName("Aisle Dairy & Eggs");
  });
});
