import { afterEach, describe, expect, it, vi } from "vitest";

import { errorCode } from "@/lib/api.ts";

import { deleteItem, fetchList, updateItem } from "./shopping.api.ts";

/** Records the request the RPC client makes, answering it with an empty success */
function recordRequests() {
  const requests: { method: string; path: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input), "http://app.test");
      requests.push({ method: init?.method ?? "GET", path: url.pathname + url.search + url.hash });
      return new Response(JSON.stringify({ item: {} }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
  return requests;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("list and item ids in request paths", () => {
  // A crafted link like /lists/<id>%3F hands the page a list id ending in "?". Unencoded, removing
  // an item would send DELETE /lists/<id>?/items/<item>, which the API reads as deleting the list.
  it.each(["list?", "list#", "list/other"])("keeps %j inside its own path segment", async (id) => {
    const requests = recordRequests();
    await deleteItem(id, "milk");
    await updateItem(id, "milk", { name: "Oat milk" });

    const encoded = encodeURIComponent(id);
    expect(requests).toEqual([
      { method: "DELETE", path: `/api/shopping/lists/${encoded}/items/milk` },
      { method: "PATCH", path: `/api/shopping/lists/${encoded}/items/milk` },
    ]);
  });
});

const one = (id: string) => `/api/shopping/lists/${id}`;
const list = (id: string) => ({ id, name: `List ${id}`, items: [] });
const reply = (body: unknown, status = 200) => Response.json(body, { status });
const refusal = (code: string, status: number) => reply({ error: { code, message: code } }, status);
const ask = (...ids: string[]) => Promise.allSettled(ids.map((id) => fetchList(id)));

const TOGETHER = "/api/shopping/lists-with-items?ids=";

/** An API with these lists; `together` answers in place of the route for several */
function api(kept: string[], together?: () => Response) {
  const paths: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(input instanceof Request ? input.url : String(input), "http://app.test");
      paths.push(url.pathname + decodeURIComponent(url.search));
      const ids = url.searchParams.get("ids")?.split(",");
      if (ids) {
        return together?.() ?? reply({ lists: kept.filter((id) => ids.includes(id)).map(list) });
      }
      const id = url.pathname.split("/").at(-1) ?? "";
      return kept.includes(id) ? reply({ list: list(id) }) : refusal("LIST_NOT_FOUND", 404);
    }),
  );
  return paths;
}

const got = (id: string) => ({ status: "fulfilled", value: list(id) });

describe("lists asked for together", () => {
  it("go in one request, each caller getting its own list", async () => {
    const paths = api(["a", "b", "c"]);

    expect(await ask("c", "a", "b")).toEqual([got("c"), got("a"), got("b")]);
    expect(paths).toEqual([`${TOGETHER}c,a,b`]);
  });

  it("ask for a single list on its own route", async () => {
    const paths = api(["a"]);

    expect(await ask("a")).toEqual([got("a")]);
    expect(paths).toEqual([one("a")]);
  });

  it("start a new request in the next tick", async () => {
    const paths = api(["a", "b", "c", "d"]);
    const first = ask("a", "b");
    await Promise.resolve();
    const second = ask("c", "d");

    expect(await first).toEqual([got("a"), got("b")]);
    expect(await second).toEqual([got("c"), got("d")]);
    expect(paths).toEqual([`${TOGETHER}a,b`, `${TOGETHER}c,d`]);
  });

  it("fail only for the list that's gone, with its own error", async () => {
    const paths = api(["a", "b"]);

    const [a, gone, b] = await ask("a", "gone", "b");

    expect([a, b]).toEqual([got("a"), got("b")]);
    expect(gone?.status === "rejected" && errorCode(gone.reason)).toBe("LIST_NOT_FOUND");
    expect(paths).toEqual([`${TOGETHER}a,gone,b`, one("gone")]);
  });

  it("load one at a time from an API that doesn't know the route", async () => {
    const paths = api(["a", "b"], () => refusal("NOT_FOUND", 404));

    expect(await ask("a", "b")).toEqual([got("a"), got("b")]);
    expect(paths).toEqual([`${TOGETHER}a,b`, one("a"), one("b")]);
  });

  it.each([
    [
      "the network fails",
      () => {
        throw new TypeError("Failed to fetch");
      },
    ],
    ["the API is down behind its proxy", () => new Response("Bad gateway", { status: 502 })],
    ["the answer isn't the API's", () => reply({})],
  ])("all fail, asking nothing more, when %s", async (_, together) => {
    const paths = api(["a", "b"], together);

    const results = await ask("a", "b");

    expect(results.map(({ status }) => status)).toEqual(["rejected", "rejected"]);
    expect(paths).toEqual([`${TOGETHER}a,b`]);
  });
});
