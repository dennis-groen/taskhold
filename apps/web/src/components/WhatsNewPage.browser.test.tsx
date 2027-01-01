import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router";
import { beforeEach, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { removeStorage, writeStorage } from "@taskhold/core/lib/device-storage.ts";
import { announceNewVersion, provideNewVersionCheck } from "@/lib/new-version.ts";
import { WhatsNewPage } from "./WhatsNewPage.tsx";
import "@/styles/globals.css";

const SWITCHED_FROM_KEY = "taskhold-switched-by-hand-from";

beforeEach(() => removeStorage(SWITCHED_FROM_KEY));

async function openPage() {
  const router = createRouter({
    routeTree: createRootRoute({ component: WhatsNewPage }),
    history: createMemoryHistory(),
  });
  const screen = await render(<RouterProvider router={router} />);
  const row = screen.getByRole("button", { name: /new version$/ });
  await expect.element(row).toBeVisible();
  return { screen, row };
}

it("keeps the version row in the same place after switching to a new version", async () => {
  const before = await openPage();
  const placeBefore = before.row.element().getBoundingClientRect().top;
  await before.screen.unmount();

  writeStorage(SWITCHED_FROM_KEY, "an earlier build");
  const after = await openPage();
  await expect.element(after.screen.getByText("Switched to the new version")).toBeVisible();
  expect(after.row.element().getBoundingClientRect().top).toBe(placeBefore);
});

it("keeps focus on the row while it checks, and checks once when tapped again", async () => {
  let checks = 0;
  const takeBack = provideNewVersionCheck(() => {
    checks += 1;
    return new Promise(() => {});
  });
  const { row } = await openPage();
  await row.click();
  await expect.element(row).toHaveAttribute("aria-disabled", "true");
  await expect.element(row).toHaveFocus();
  row.element().dispatchEvent(new MouseEvent("click", { bubbles: true }));
  expect(checks).toBe(1);
  takeBack();
});

it("offers to switch once a new version is ready while the page is open", async () => {
  const { screen } = await openPage();
  await expect
    .element(screen.getByRole("button", { name: "Check for a new version" }))
    .toBeVisible();
  announceNewVersion();
  const ready = screen.getByRole("button", { name: "Switch to the new version" });
  await expect.element(ready).toHaveAccessibleDescription("Downloaded and ready");
});
