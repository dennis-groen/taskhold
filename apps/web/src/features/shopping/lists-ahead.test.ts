import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchListsAhead } from "./lists-ahead.ts";
import { listQuery, listsQuery } from "./shopping.queries.ts";

const fetchList = vi.hoisted(() => vi.fn(async (id: string) => ({ id, items: [] })));
vi.mock("./shopping.api.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./shopping.api.ts")>()),
  fetchList,
}));

/** The overview's lists, as the API sends them: oldest first */
function lists(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: `list-${index + 1}`,
    name: `List ${index + 1}`,
    itemCount: 0,
    openCount: 0,
  }));
}

beforeEach(() => {
  fetchList.mockClear();
});

describe("loading lists before they're opened", () => {
  it("loads the lists the device doesn't have, leaving the ones it has", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(listsQuery().queryKey, lists(3));
    await queryClient.prefetchQuery(listQuery("list-2"));
    fetchList.mockClear();

    fetchListsAhead(queryClient);

    expect(fetchList.mock.calls.map(([id]) => id)).toEqual(["list-1", "list-3"]);
  });

  it("loads the first ten of a long overview", () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(listsQuery().queryKey, lists(50));

    fetchListsAhead(queryClient);

    expect(fetchList).toHaveBeenCalledTimes(10);
    expect(fetchList).toHaveBeenLastCalledWith("list-10");
  });

  it("does nothing before the overview's lists are loaded", () => {
    fetchListsAhead(new QueryClient());

    expect(fetchList).not.toHaveBeenCalled();
  });
});
