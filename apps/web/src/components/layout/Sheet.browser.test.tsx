import { afterEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import { DrawerTitle } from "@/components/ui/drawer";
import "@/styles/globals.css";

import { Sheet, SheetContent } from "./Sheet.tsx";

afterEach(() => page.viewport(414, 896));

/** Where a dialog has come to rest, once it stops moving */
async function restingBox(name: string): Promise<DOMRect> {
  const dialog = page.getByRole("dialog", { name });
  await expect.element(dialog).toBeVisible();
  const box = () => dialog.element().getBoundingClientRect();
  let last = box();
  await vi.waitFor(
    () => {
      const now = box();
      const still = now.x === last.x && now.y === last.y && now.width === last.width;
      last = now;
      if (!still) throw new Error("Still moving");
    },
    { interval: 100, timeout: 3000 },
  );
  return last;
}

function leftOfPanelBehind(): number | undefined {
  return document.querySelector("[data-nested-drawer-open]")?.getBoundingClientRect().left;
}

function OneSheet() {
  return (
    <Sheet defaultOpen>
      <SheetContent>
        <DrawerTitle>Edit item</DrawerTitle>
      </SheetContent>
    </Sheet>
  );
}

it("opens as a panel down the right side on a wide screen", async () => {
  await page.viewport(1280, 800);
  await render(<OneSheet />);
  const box = await restingBox("Edit item");
  expect([box.right, box.top, box.width, box.height]).toEqual([1280, 0, 440, 800]);
});

it("opens from the bottom, full width, on a phone", async () => {
  await page.viewport(390, 800);
  await render(<OneSheet />);
  const box = await restingBox("Edit item");
  expect([box.left, box.width, box.bottom]).toEqual([0, 390, 800]);
});

it("stacks a second panel on the first, and Escape goes back one at a time", async () => {
  await page.viewport(1280, 800);
  await render(
    <Sheet defaultOpen>
      <SheetContent>
        <DrawerTitle>Kinds</DrawerTitle>
        <Sheet defaultOpen>
          <SheetContent>
            <DrawerTitle>Wi-Fi</DrawerTitle>
          </SheetContent>
        </Sheet>
      </SheetContent>
    </Sheet>,
  );
  const front = await restingBox("Wi-Fi");
  expect([front.right, front.width]).toEqual([1280, 440]);
  // The first one peeks out beside the one on top, once it has moved over
  await expect.poll(leftOfPanelBehind).toBeLessThan(front.left - 10);

  await userEvent.keyboard("{Escape}");
  await expect.element(page.getByRole("dialog", { name: "Wi-Fi" })).not.toBeInTheDocument();
  await expect.element(page.getByRole("dialog", { name: "Kinds" })).toBeVisible();
});
