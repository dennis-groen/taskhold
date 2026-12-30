import { QueryClient } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";

import { createRowStore, STUCK_AFTER_MS } from "./connection-row.ts";
import { followChanges } from "./use-connection-status.ts";

it("doesn't say changes were sent when signing out dropped them", () => {
  let now = 0;
  let wake: () => void = vi.fn();
  const store = createRowStore(true, 0, {
    now: () => now,
    after: (run) => {
      wake = run;
      return () => {};
    },
  });
  const queryClient = new QueryClient();
  const stop = followChanges(queryClient, store);
  for (const variables of ["milk", "bread"]) {
    void queryClient
      .getMutationCache()
      .build(queryClient, { mutationFn: () => new Promise(() => {}) })
      .execute(variables);
  }
  now = STUCK_AFTER_MS;
  wake();
  expect(store.getSnapshot().row.phase).toBe("stuck");

  queryClient.clear();
  expect(store.getSnapshot().row.phase).toBe("hidden");
  stop();
});
