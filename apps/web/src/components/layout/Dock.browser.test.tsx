import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router";
import { expect, it } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";

import { notify } from "@/lib/feedback.ts";
import { useConnectionStatus } from "@/lib/use-connection-status.ts";
import "@/styles/globals.css";

import { Dock } from "./Dock.tsx";

function ChoresDock() {
  return (
    <Dock
      addButton={
        <button type="button" data-testid="field">
          Add a chore
        </button>
      }
      addLabel="Add a chore"
      badges={{}}
      connection={useConnectionStatus()}
      rowShown={false}
      onOpenWaiting={() => {}}
      addFocused={false}
      onAddFocused={() => {}}
    />
  );
}

it("folds the add field while a toast shows, so the toast covers no row, until it's asked for", async () => {
  await page.viewport(360, 640);
  const router = createRouter({
    routeTree: createRootRoute({ component: ChoresDock }),
    history: createMemoryHistory(),
  });
  const { container } = await render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  const field = page.getByTestId("field");
  await expect.element(field).toBeVisible();
  const dock = container.querySelector("[data-bottom-nav]");
  expect(dock?.hasAttribute("data-folded")).toBe(false);

  notify("Water the plants is done");
  await expect.poll(() => dock?.hasAttribute("data-folded")).toBe(true);

  // The + brings the field back and puts focus on it, the toast still up
  dock?.querySelector<HTMLElement>("li > button")?.click();
  await expect.element(field).toHaveFocus();
  expect(dock?.hasAttribute("data-folded")).toBe(false);
});
