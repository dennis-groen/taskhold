import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { db } from "../../db/db.ts";
import { shoppingItem, shoppingList } from "./shopping.table.ts";
import {
  errorCode,
  householdWith,
  json,
  postWithoutBody,
  signUp,
  type TestUser,
} from "../../../test/harness.ts";

async function listOf(person: TestUser, name = "Groceries") {
  const { list } = await json(await person.api.shopping.lists.$post({ json: { name } }), 201);
  return list;
}

/** A list with Milk, ticked by Ann, and Bread, ticked by Bob after she tapped Clear offline */
async function clearedLate() {
  const ann = await signUp("Ann");
  const bob = await signUp("Bob");
  await householdWith(ann, bob);
  const list = await listOf(ann);
  const param = { listId: list.id };
  const ticked = async (person: TestUser, name: string) => {
    const items = person.api.shopping.lists[":listId"].items;
    const { item } = await json(await items.$post({ param, json: { name } }), 201);
    await json(
      await items[":itemId"].$patch({
        param: { ...param, itemId: item.id },
        json: { checked: true },
      }),
      200,
    );
    return item.id;
  };
  const milk = await ticked(ann, "Milk");
  const bread = await ticked(bob, "Bread");
  const left = async () => {
    const { list: now } = await json(await ann.api.shopping.lists[":listId"].$get({ param }), 200);
    return now.items.map((item) => item.name);
  };
  return { ann, bob, param, milk, bread, left };
}

describe("shopping lists", () => {
  it("can be renamed and deleted by a member, items included", async () => {
    const owner = await signUp();
    const member = await signUp();
    await householdWith(owner, member);
    const list = await listOf(owner);
    const lists = member.api.shopping.lists[":listId"];
    const param = { listId: list.id };
    const { item } = await json(await lists.items.$post({ param, json: { name: "Bread" } }), 201);

    expect((await lists.$patch({ param, json: { name: "Market" } })).status).toBe(204);
    expect(
      (await json(await owner.api.shopping.lists[":listId"].$get({ param }), 200)).list.name,
    ).toBe("Market");

    const removed = await lists.items[":itemId"].$delete({ param: { ...param, itemId: item.id } });
    expect(removed.status).toBe(204);
    expect((await json(await lists.$get({ param }), 200)).list.items).toEqual([]);

    expect((await lists.$delete({ param })).status).toBe(204);
    expect(await errorCode(await lists.$get({ param }), 404)).toBe("LIST_NOT_FOUND");
    expect((await json(await owner.api.shopping.lists.$get(), 200)).lists).toEqual([]);
  });

  it("are shared by everyone in the household", async () => {
    const owner = await signUp("Owner");
    const member = await signUp("Member");
    await householdWith(owner, member);
    const list = await listOf(owner);

    const added = await member.api.shopping.lists[":listId"].items.$post({
      param: { listId: list.id },
      json: { name: "Oat milk", quantity: "2" },
    });
    const { item } = await json(added, 201);
    expect(item).toMatchObject({ name: "Oat milk", quantity: "2", checked: false });
    expect(item.addedBy).toEqual({ id: member.id, name: "Member" });

    const checked = await owner.api.shopping.lists[":listId"].items[":itemId"].$patch({
      param: { listId: list.id, itemId: item.id },
      json: { checked: true },
    });
    const { item: after } = await json(checked, 200);
    expect(after.checked).toBe(true);
    expect(after.checkedBy).toEqual({ id: owner.id, name: "Owner" });
    expect(Temporal.Instant.from(after.checkedAt ?? "")).toBeInstanceOf(Temporal.Instant);

    const { lists } = await json(await member.api.shopping.lists.$get(), 200);
    expect(lists).toEqual([{ id: list.id, name: "Groceries", itemCount: 1, openCount: 0 }]);
  });

  it("look missing to other households, for every action", async () => {
    const owner = await signUp();
    const outsider = await signUp();
    await householdWith(owner);
    await householdWith(outsider);
    const list = await listOf(owner);
    const { item } = await json(
      await owner.api.shopping.lists[":listId"].items.$post({
        param: { listId: list.id },
        json: { name: "Bread" },
      }),
      201,
    );

    const lists = outsider.api.shopping.lists[":listId"];
    const param = { listId: list.id };
    const itemParam = { ...param, itemId: item.id };
    const attempts = [
      lists.$get({ param }),
      lists.$patch({ param, json: { name: "Mine now" } }),
      lists.items.$post({ param, json: { name: "Sneaky" } }),
      lists.items[":itemId"].$patch({ param: itemParam, json: { checked: true } }),
      lists.items[":itemId"].$delete({ param: itemParam }),
      lists["clear-checked"].$post({ param, json: {} }),
    ];
    for (const attempt of await Promise.all(attempts)) {
      expect(await errorCode(attempt, 404)).toBe("LIST_NOT_FOUND");
    }
    // Deleting another household's list does nothing, like deleting one that's already gone
    expect((await lists.$delete({ param })).status).toBe(204);
    expect((await json(await outsider.api.shopping.lists.$get(), 200)).lists).toEqual([]);

    // Nothing changed for the owner
    const { list: unchanged } = await json(
      await owner.api.shopping.lists[":listId"].$get({ param }),
      200,
    );
    expect(unchanged).toMatchObject({
      name: "Groceries",
      items: [{ name: "Bread", checked: false }],
    });
  });

  it("can't take over another household's list by reusing its id", async () => {
    const owner = await signUp();
    const other = await signUp();
    await householdWith(owner);
    await householdWith(other);
    const id = randomUUID();
    await json(await owner.api.shopping.lists.$post({ json: { id, name: "Mine" } }), 201);

    const reuse = await other.api.shopping.lists.$post({ json: { id, name: "Overwritten" } });
    expect(await errorCode(reuse, 409)).toBe("LIST_ID_TAKEN");
    const { lists } = await json(await owner.api.shopping.lists.$get(), 200);
    expect(lists.map((list) => list.name)).toEqual(["Mine"]);
    expect((await json(await other.api.shopping.lists.$get(), 200)).lists).toEqual([]);
  });

  it("let anyone in the household fix an item's name and quantity", async () => {
    const owner = await signUp("Owner");
    const member = await signUp("Member");
    await householdWith(owner, member);
    const list = await listOf(owner);
    const { item } = await json(
      await owner.api.shopping.lists[":listId"].items.$post({
        param: { listId: list.id },
        json: { name: "Bred" },
      }),
      201,
    );
    const edit = (changes: { name?: string; quantity?: string | null }) =>
      member.api.shopping.lists[":listId"].items[":itemId"].$patch({
        param: { listId: list.id, itemId: item.id },
        json: changes,
      });

    const { item: fixed } = await json(await edit({ name: " Bread ", quantity: " 2 " }), 200);
    expect(fixed).toMatchObject({ id: item.id, name: "Bread", quantity: "2", checked: false });
    // Still credited to whoever added it
    expect(fixed.addedBy).toEqual({ id: owner.id, name: "Owner" });

    // Only what's sent changes, and a blank or null quantity clears it
    expect((await json(await edit({ quantity: "" }), 200)).item).toMatchObject({
      name: "Bread",
      quantity: null,
    });
    await json(await edit({ quantity: "500 g" }), 200);
    expect((await json(await edit({ quantity: null }), 200)).item.quantity).toBeNull();

    expect(await errorCode(await edit({ name: "  " }), 400)).toBe("INVALID_REQUEST");
    expect(await errorCode(await edit({ quantity: "x".repeat(21) }), 400)).toBe("INVALID_REQUEST");
    expect(await errorCode(await edit({}), 400)).toBe("INVALID_REQUEST");
  });

  it("clear only the checked items", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const list = await listOf(owner);
    const items = owner.api.shopping.lists[":listId"].items;
    const param = { listId: list.id };
    const { item: bought } = await json(
      await items.$post({ param, json: { name: "Apples" } }),
      201,
    );
    await json(await items.$post({ param, json: { name: "Pears" } }), 201);
    await json(
      await items[":itemId"].$patch({
        param: { ...param, itemId: bought.id },
        json: { checked: true },
      }),
      200,
    );

    const cleared = await owner.api.shopping.lists[":listId"]["clear-checked"].$post({
      param,
      json: {},
    });
    expect(await json(cleared, 200)).toEqual({ removed: 1 });
    const { list: after } = await json(
      await owner.api.shopping.lists[":listId"].$get({ param }),
      200,
    );
    expect(after.items.map((item) => item.name)).toEqual(["Pears"]);
  });

  it("keep what a housemate ticked after a clear that arrives late", async () => {
    const { ann, param, milk, left } = await clearedLate();
    const clear = () =>
      ann.api.shopping.lists[":listId"]["clear-checked"].$post({
        param,
        json: { itemIds: [milk] },
      });

    expect(await json(await clear(), 200)).toEqual({ removed: 1 });
    expect(await left()).toEqual(["Bread"]);
    expect(await json(await clear(), 200)).toEqual({ removed: 0 });
  });

  it("keep an item unticked again before a late clear arrives", async () => {
    const { ann, bob, param, milk, bread, left } = await clearedLate();
    await json(
      await bob.api.shopping.lists[":listId"].items[":itemId"].$patch({
        param: { ...param, itemId: milk },
        json: { checked: false },
      }),
      200,
    );
    const cleared = await ann.api.shopping.lists[":listId"]["clear-checked"].$post({
      param,
      json: { itemIds: [milk, bread] },
    });
    expect(await json(cleared, 200)).toEqual({ removed: 1 });
    expect(await left()).toEqual(["Milk"]);
  });

  it("clear every checked item for an app from before it named them, which sends no body", async () => {
    const { ann, param, left } = await clearedLate();
    const response = await postWithoutBody(
      ann,
      `/api/shopping/lists/${param.listId}/clear-checked`,
    );
    expect(response.status).toBe(200);
    expect(await left()).toEqual([]);
  });

  it("can be removed twice, so a removal whose answer got lost can be sent again", async () => {
    const { ann, param, milk } = await clearedLate();
    const remove = () =>
      ann.api.shopping.lists[":listId"].items[":itemId"].$delete({
        param: { ...param, itemId: milk },
      });
    expect((await remove()).status).toBe(204);
    expect((await remove()).status).toBe(204);
  });
});

describe("limits", () => {
  it("still accept a retry of a list that got in when the household is at its limit", async () => {
    const owner = await signUp();
    const household = await householdWith(owner);
    const id = randomUUID();
    await json(await owner.api.shopping.lists.$post({ json: { id, name: "The 50th" } }), 201);
    await db
      .insert(shoppingList)
      .values(
        Array.from({ length: 49 }, (_, n) => ({ householdId: household.id, name: `List ${n}` })),
      );

    const retry = await owner.api.shopping.lists.$post({ json: { id, name: "The 50th" } });
    expect(retry.status).toBe(201);
    const oneMore = await owner.api.shopping.lists.$post({ json: { name: "One more" } });
    expect(await errorCode(oneMore, 409)).toBe("LIST_LIMIT_REACHED");
  });

  it("stop a list at 500 items, but still accept a retry of an add that got in", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const list = await listOf(owner);
    const items = owner.api.shopping.lists[":listId"].items;
    const param = { listId: list.id };
    const last = randomUUID();
    await db
      .insert(shoppingItem)
      .values(Array.from({ length: 499 }, (_, n) => ({ listId: list.id, name: `Item ${n}` })));
    await json(await items.$post({ param, json: { id: last, name: "The 500th" } }), 201);

    expect(await errorCode(await items.$post({ param, json: { name: "Too many" } }), 409)).toBe(
      "ITEM_LIMIT_REACHED",
    );
    await json(await items.$post({ param, json: { id: last, name: "The 500th" } }), 201);
  });
});
