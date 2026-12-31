import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useRef } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { USUAL_AISLES } from "@taskhold/core/features/shopping/aisles.ts";
import type {
  ShoppingItem,
  ShoppingList,
  ShoppingTrip,
} from "@taskhold/core/features/shopping/shopping.api.ts";
import { listQuery } from "@taskhold/core/features/shopping/shopping.queries.ts";
import { ShoppingTripBar } from "./ShoppingTripBar.tsx";

const api = vi.hoisted(() => ({
  startTrip: vi.fn<() => Promise<unknown>>(),
  endTrip: vi.fn<() => Promise<void>>(),
  fetchList: vi.fn<() => Promise<unknown>>(),
}));
vi.mock("@taskhold/core/features/shopping/shopping.api.ts", () => api);
vi.mock("@taskhold/core/lib/feedback.ts", () => ({ changeFailed: vi.fn() }));

const sam = { id: "sam", name: "Sam", image: null };
const joinedAt = "2026-11-01T12:00:00Z";
const noorOut = { id: "noor", name: "Noor", joinedAt };
const samOut = { id: "sam", name: "Sam", joinedAt };
const milk: ShoppingItem = {
  id: "milk",
  name: "Milk",
  quantity: null,
  checked: false,
  checkedAt: null,
  checkedBy: null,
  createdAt: joinedAt,
  photoId: null,
  addedBy: null,
};

function tripWith(...shoppers: ShoppingTrip["shoppers"]): ShoppingTrip {
  return { id: "trip", startedAt: joinedAt, shopper: shoppers[0] ?? null, shoppers };
}

function Bar() {
  const barRef = useRef<HTMLDivElement>(null);
  return (
    <ShoppingTripBar
      listId="list"
      viewer={sam}
      hasHousemates
      items={[milk]}
      aisles={USUAL_AISLES}
      newCount={0}
      allTicked={false}
      leftNote={null}
      barRef={barRef}
    />
  );
}

function renderBar(trip: ShoppingTrip) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY, retry: false } },
  });
  const list: ShoppingList = {
    id: "list",
    name: "Groceries",
    items: [milk],
    trip,
    aisleOrder: null,
    sortByAisle: null,
  };
  queryClient.setQueryData(listQuery("list").queryKey, list);
  return render(
    <QueryClientProvider client={queryClient}>
      <Bar />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  api.fetchList.mockRejectedValue(new TypeError("Failed to fetch"));
});

it("moves focus to the bar when you join, and back to the button when you leave", async () => {
  api.startTrip.mockResolvedValue(tripWith(noorOut, samOut));
  api.endTrip.mockResolvedValue();
  const screen = await renderBar(tripWith(noorOut));

  await screen.getByRole("button", { name: "Join Noor" }).click();
  await expect.element(screen.getByText("You're out shopping")).toHaveFocus();

  await screen.getByRole("button", { name: "Leave trip" }).click();
  await expect.element(screen.getByRole("button", { name: "Join Noor" })).toHaveFocus();
});

it("moves focus back to the bar when leaving fails", async () => {
  const answer: { reject?: (error: Error) => void } = {};
  api.endTrip.mockReturnValue(new Promise((_, reject) => (answer.reject = reject)));
  const screen = await renderBar(tripWith(noorOut, samOut));

  await screen.getByRole("button", { name: "Leave trip" }).click();
  await expect.element(screen.getByRole("button", { name: "Join Noor" })).toHaveFocus();
  answer.reject?.(new TypeError("Failed to fetch"));
  await expect.element(screen.getByText("You're out shopping")).toHaveFocus();
});
