import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import type { ShoppingList } from "./shopping.api.ts";
import { listQuery } from "./shopping.queries.ts";
import { listYoureShopping, tripsNow } from "./trips-now.ts";

const startedAt = Temporal.Now.instant().subtract({ minutes: 20 }).toString();
const sam = { id: "sam", name: "Sam de Wit", joinedAt: startedAt };
const noor = { id: "noor", name: "Noor Bakker", joinedAt: startedAt };

const list = (id: string, ...shoppers: (typeof sam)[]): ShoppingList => ({
  id,
  name: `List ${id}`,
  items: [],
  aisleOrder: null,
  sortByAisle: null,
  trip: shoppers[0] ? { id: `trip-${id}`, startedAt, shopper: shoppers[0], shoppers } : null,
});

describe("tripsNow", () => {
  it("has every list someone is shopping from, and whether you are", () => {
    const trips = tripsNow([list("a"), list("b", noor), list("c", sam, noor)], "sam");
    expect(trips.map(({ listName, who, yours }) => [listName, who, yours])).toEqual([
      ["List b", "Noor is out shopping", false],
      ["List c", "You're out shopping with Noor", true],
    ]);
  });
});

describe("listYoureShopping", () => {
  it("is the saved list you're out with, and no one else's", () => {
    const queryClient = new QueryClient();
    const save = (saved: ShoppingList) =>
      queryClient.setQueryData(listQuery(saved.id).queryKey, saved);
    expect(listYoureShopping(queryClient, "sam")).toBeNull();
    save(list("a", noor));
    save(list("b", sam));
    expect(listYoureShopping(queryClient, "sam")).toBe("b");
    expect(listYoureShopping(queryClient, "kim")).toBeNull();
  });

  it("isn't a trip the API has ended since, which the saved copy can't know", () => {
    const queryClient = new QueryClient();
    const saved = list("a", sam);
    const yesterday = Temporal.Now.instant().subtract({ hours: 20 }).toString();
    queryClient.setQueryData(listQuery("a").queryKey, {
      ...saved,
      trip: saved.trip && { ...saved.trip, startedAt: yesterday },
    });
    expect(listYoureShopping(queryClient, "sam")).toBeNull();
  });
});
