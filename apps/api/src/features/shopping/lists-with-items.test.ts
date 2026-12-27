import { randomUUID } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

import { errorCode, householdWith, json, signUp, type TestUser } from "../../../test/harness.ts";
import { pool } from "../../db/db.ts";

async function listOf(person: TestUser, name: string, items: string[] = []): Promise<string> {
  const { list } = await json(await person.api.shopping.lists.$post({ json: { name } }), 201);
  for (const item of items) {
    const added = await person.api.shopping.lists[":listId"].items.$post({
      param: { listId: list.id },
      json: { name: item },
    });
    await json(added, 201);
  }
  return list.id;
}

const askFor = (person: TestUser, ids: string[]) =>
  person.api.shopping["lists-with-items"].$get({ query: { ids: ids.join(",") } });

describe("lists asked for together", () => {
  it("come as each does by itself: items, trip and aisles", async () => {
    const owner = await signUp("Owner");
    await householdWith(owner);
    const groceries = await listOf(owner, "Groceries", ["Milk", "Bread"]);
    const market = await listOf(owner, "Market", ["Apples"]);
    const empty = await listOf(owner, "Empty");
    const lists = owner.api.shopping.lists[":listId"];
    const param = { listId: market };
    await json(await lists.trip.$post({ param, json: { id: randomUUID() } }), 200);
    await lists["aisle-order"].$put({ param, json: { order: ["Bakery", "Produce"] } });
    await lists["sort-by-aisle"].$put({ param, json: { sortByAisle: false } });

    const together = await json(await askFor(owner, [empty, market, groceries]), 200);

    const alone = await Promise.all(
      [groceries, market, empty].map(
        async (listId) => (await json(await lists.$get({ param: { listId } }), 200)).list,
      ),
    );
    expect(alone[1]).toMatchObject({
      trip: { shopper: { name: "Owner" } },
      aisleOrder: ["Bakery", "Produce"],
      sortByAisle: false,
    });
    expect(together.lists).toEqual(alone);
  });

  it("leave out another household's lists and ones that don't exist", async () => {
    const owner = await signUp();
    const outsider = await signUp();
    await householdWith(owner);
    await householdWith(outsider);
    const mine = await listOf(owner, "Mine", ["Milk"]);
    const theirs = await listOf(outsider, "Theirs", ["Secret"]);

    const { lists } = await json(await askFor(owner, [theirs, mine, randomUUID()]), 200);

    expect(lists.map((list) => list.id)).toEqual([mine]);
    expect((await json(await askFor(owner, [theirs]), 200)).lists).toEqual([]);
  });

  it("are turned down with an id that isn't one, or more than a household can have", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const ids = Array.from({ length: 51 }, () => randomUUID());

    expect(await errorCode(await askFor(owner, [randomUUID(), "groceries"]), 400)).toBe(
      "INVALID_REQUEST",
    );
    expect(await errorCode(await askFor(owner, []), 400)).toBe("INVALID_REQUEST");
    expect(await errorCode(await askFor(owner, ids), 400)).toBe("INVALID_REQUEST");
    expect((await askFor(owner, ids.slice(1))).status).toBe(200);
  });

  it("take as many database queries for ten lists as for one", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const ids: string[] = [];
    for (let count = 1; count <= 10; count++) ids.push(await listOf(owner, `List ${count}`, ["A"]));
    const query = vi.spyOn(pool, "query");
    const queriesFor = async (listIds: string[]) => {
      query.mockClear();
      expect((await json(await askFor(owner, listIds), 200)).lists).toHaveLength(listIds.length);
      return query.mock.calls.length;
    };

    const forOne = await queriesFor(ids.slice(0, 1));
    const forTen = await queriesFor(ids);
    query.mockRestore();

    expect(forOne).toBeGreaterThan(0);
    expect(forTen).toBe(forOne);
  });
});
