import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

// Laid out as in the app: where a tap lands depends on it
import "@/styles/globals.css";

import type { ShoppingItem } from "../shopping.api.ts";
import { ShoppingItemRow } from "./ShoppingItemRow.tsx";

const bulbs: ShoppingItem = {
  id: "bulbs",
  name: "Light bulbs",
  quantity: "4",
  checked: false,
  addedBy: { id: "sam", name: "Sam" },
  checkedBy: null,
  checkedAt: null,
  createdAt: "2026-12-18T10:00:00Z",
  photoId: "photo",
};

async function row(item: ShoppingItem = bulbs) {
  const handlers = { onToggle: vi.fn(), onEdit: vi.fn(), onShowPhoto: vi.fn() };
  const screen = await render(
    <ul className="w-[390px]">
      <ShoppingItemRow item={item} viewerId="me" showAddedBy {...handlers} />
    </ul>,
  );
  return { screen, ...handlers };
}

describe("ShoppingItemRow", () => {
  it("opens the photo from the camera after the name, and the sheet from anywhere else on the row", async () => {
    const { screen, onEdit, onShowPhoto, onToggle } = await row();

    await screen.getByRole("button", { name: "Photo of Light bulbs" }).click();
    expect(onShowPhoto).toHaveBeenCalledOnce();
    expect(onEdit).not.toHaveBeenCalled();

    // The amount sits under the name's button, which reaches across the row: a tap there is the
    // button's, wherever the browser finds it
    await screen.getByText("4", { exact: true }).click({ force: true });
    expect(onEdit).toHaveBeenCalledOnce();

    await screen.getByRole("checkbox").click();
    expect(onToggle).toHaveBeenCalledExactlyOnceWith(true);
    expect(onShowPhoto).toHaveBeenCalledOnce();
  });

  it("tells screen readers the item has a photo, and shows no camera without one", async () => {
    const { screen } = await row();
    await expect
      .element(screen.getByRole("checkbox"))
      .toHaveAccessibleDescription("Added by Sam. Has a photo");

    const plain = await row({ ...bulbs, id: "hooks", name: "Picture hooks", photoId: null });
    await expect
      .element(plain.screen.getByRole("button", { name: "Photo of Picture hooks" }))
      .not.toBeInTheDocument();
  });
});
