// Where a household keeps its items, and the order a list's shop has its aisles in
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { db } from "../../db/db.ts";
import { shoppingList } from "./shopping.table.ts";
import { errorCode, householdWith, json, signUp, type TestUser } from "../../../test/harness.ts";

async function listOf(person: TestUser) {
  const { list } = await json(
    await person.api.shopping.lists.$post({ json: { name: "Groceries" } }),
    201,
  );
  return list;
}

describe("aisles", () => {
  it("keep a moved item in its new aisle for the whole household, until it's put back", async () => {
    const owner = await signUp();
    const member = await signUp();
    const outsider = await signUp();
    await householdWith(owner, member);
    await householdWith(outsider);
    const aisles = owner.api.shopping.aisles;

    expect((await aisles.$put({ json: { name: " Oat Milk ", aisle: "Pantry" } })).status).toBe(204);
    // Sent twice, or moved again, it's still one row
    await aisles.$put({ json: { name: "oat milk", aisle: "Pantry" } });
    await aisles.$put({ json: { name: "oat milk", aisle: "Drinks" } });
    expect((await json(await member.api.shopping.aisles.$get(), 200)).choices).toEqual([
      { name: "oat milk", aisle: "Drinks" },
    ]);
    expect((await json(await outsider.api.shopping.aisles.$get(), 200)).choices).toEqual([]);

    expect((await aisles.$put({ json: { name: "oat milk", aisle: null } })).status).toBe(204);
    expect((await json(await aisles.$get(), 200)).choices).toEqual([]);
  });

  it("go in the order a list's shop has them, for everyone, until it's reset", async () => {
    const owner = await signUp();
    const member = await signUp();
    await householdWith(owner, member);
    const list = await listOf(owner);
    expect(list.aisleOrder).toBeNull();
    const param = { listId: list.id };
    const order = owner.api.shopping.lists[":listId"]["aisle-order"];

    expect((await order.$put({ param, json: { order: ["Drinks", "Produce"] } })).status).toBe(204);
    const seen = await json(await member.api.shopping.lists[":listId"].$get({ param }), 200);
    expect(seen.list.aisleOrder).toEqual(["Drinks", "Produce"]);

    const twice = await order.$put({ param, json: { order: ["Drinks", "Drinks"] } });
    expect(twice.status).toBe(400);

    expect((await order.$put({ param, json: { order: null } })).status).toBe(204);
    const reset = await json(await owner.api.shopping.lists[":listId"].$get({ param }), 200);
    expect(reset.list.aisleOrder).toBeNull();
  });

  it("leave out an aisle saved before it was renamed", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const list = await listOf(owner);
    await db
      .update(shoppingList)
      .set({ aisleOrder: ["Deli", "Bakery"] })
      .where(eq(shoppingList.id, list.id));

    const param = { listId: list.id };
    const { list: shown } = await json(
      await owner.api.shopping.lists[":listId"].$get({ param }),
      200,
    );
    expect(shown.aisleOrder).toEqual(["Bakery"]);
  });

  it("of another household's list can't be sorted", async () => {
    const owner = await signUp();
    const outsider = await signUp();
    await householdWith(owner);
    await householdWith(outsider);
    const list = await listOf(owner);

    const attempt = await outsider.api.shopping.lists[":listId"]["aisle-order"].$put({
      param: { listId: list.id },
      json: { order: ["Bakery"] },
    });
    expect(await errorCode(attempt, 404)).toBe("LIST_NOT_FOUND");
  });
});
