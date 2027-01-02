import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router";
import { useRef } from "react";
import { expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";

import { useStartsAdding } from "./use-starts-adding.ts";

function Field() {
  const ref = useRef<HTMLInputElement>(null);
  useStartsAdding(ref);
  return <input ref={ref} aria-label="Add to Groceries" />;
}

async function open(startsAdding: boolean) {
  const history = createMemoryHistory({ initialEntries: ["/"] });
  history.replace("/", { startsAdding });
  const router = createRouter({ routeTree: createRootRoute({ component: Field }), history });
  await render(<RouterProvider router={router} />);
  return { history, field: page.getByRole("textbox", { name: "Add to Groceries" }) };
}

it("starts in the field once, so coming back to the page doesn't", async () => {
  const { history, field } = await open(true);
  await expect.element(field).toHaveFocus();
  await vi.waitFor(() => expect(history.location.state.startsAdding).toBe(false));
});

it("leaves the field alone when you just open the list", async () => {
  const { field } = await open(false);
  await expect.element(field).toBeVisible();
  await expect.element(field).not.toHaveFocus();
});
