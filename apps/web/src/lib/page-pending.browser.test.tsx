import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router";
import { expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { PAGE_PENDING } from "./page-pending.ts";

it("shows a page as soon as its data arrives, however briefly the skeleton was up", async () => {
  const router = createRouter({
    routeTree: createRootRoute({
      loader: () => new Promise((resolve) => setTimeout(resolve, 400)),
      component: () => <h1>Lists</h1>,
    }),
    history: createMemoryHistory(),
    defaultPendingComponent: () => <output>Loading</output>,
    ...PAGE_PENDING,
  });
  const { container } = await render(<RouterProvider router={router} />);

  await vi.waitFor(() => expect(container.textContent).toBe("Loading"), { interval: 10 });
  // The data is 100 ms behind the skeleton, which the router by default keeps up for 500 ms
  await vi.waitFor(() => expect(container.textContent).toBe("Lists"), {
    timeout: 350,
    interval: 10,
  });
});
