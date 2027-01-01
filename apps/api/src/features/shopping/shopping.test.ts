import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { db } from "../../db/db.ts";
import { shoppingItem, shoppingList } from "./shopping.table.ts";
import { errorCode, householdWith, json, signUp, type TestUser } from "../../../test/harness.ts";

async function listOf(person: TestUser, name = "Groceries") {
  const { list } = await json(await person.api.shopping.lists.$post({ json: { name } }), 201);
  return list;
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
    const again = await lists.items[":itemId"].$delete({ param: { ...param, itemId: item.id } });
    expect(again.status).toBe(204);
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
    expect((await lists.$delete({ param })).status).toBe(204);
    expect((await json(await outsider.api.shopping.lists.$get(), 200)).lists).toEqual([]);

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
    expect(fixed.addedBy).toEqual({ id: owner.id, name: "Owner" });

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

  it("answer an edit with the item as the list shows it, also once its people are gone", async () => {
    const owner = await signUp("Owner");
    const adder = await signUp("Adder");
    const ticker = await signUp("Ticker");
    await householdWith(owner, adder, ticker);
    const list = await listOf(owner);
    const param = { listId: list.id };
    const { item } = await json(
      await adder.api.shopping.lists[":listId"].items.$post({
        param,
        json: { name: "Bred", quantity: "2" },
      }),
      201,
    );
    const edit = async (person: TestUser, changes: { name?: string; checked?: boolean }) => {
      const { item: answer } = await json(
        await person.api.shopping.lists[":listId"].items[":itemId"].$patch({
          param: { ...param, itemId: item.id },
          json: changes,
        }),
        200,
      );
      const { list: shown } = await json(
        await owner.api.shopping.lists[":listId"].$get({ param }),
        200,
      );
      expect(shown.items).toEqual([answer]);
      return answer;
    };
    const addedBy = { id: adder.id, name: "Adder" };
    const checkedBy = { id: ticker.id, name: "Ticker" };

    expect(await edit(ticker, { checked: true })).toMatchObject({ addedBy, checkedBy });
    expect(await edit(owner, { name: "Bread" })).toMatchObject({ addedBy, checkedBy });
    expect(await edit(owner, { checked: false })).toMatchObject({ addedBy, checkedBy: null });
    await edit(ticker, { checked: true });

    expect((await ticker.api.viewer.$delete()).status).toBe(204);
    expect(await edit(owner, { name: "Rye bread" })).toMatchObject({
      addedBy,
      checkedBy: null,
      checked: true,
    });
    expect((await adder.api.viewer.$delete()).status).toBe(204);
    expect(await edit(owner, { name: "Bread" })).toMatchObject({ addedBy: null, checkedBy: null });
    expect(await edit(owner, { checked: false })).toMatchObject({ addedBy: null, checked: false });
    expect(await edit(owner, { checked: true })).toMatchObject({
      addedBy: null,
      checkedBy: { id: owner.id, name: "Owner" },
    });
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

  it("stop a household at 50 lists when several are added at the same moment", async () => {
    const owner = await signUp();
    const { id: householdId } = await householdWith(owner);
    await db
      .insert(shoppingList)
      .values(Array.from({ length: 49 }, (_, n) => ({ householdId, name: `List ${n}` })));

    const added = await Promise.all(
      Array.from({ length: 10 }, () =>
        owner.api.shopping.lists.$post({ json: { name: "One more" } }),
      ),
    );

    expect(added.filter(({ status }) => status === 201)).toHaveLength(1);
  });

  it("accept every copy of the last list when they arrive at the same moment", async () => {
    const owner = await signUp();
    const { id: householdId } = await householdWith(owner);
    const last = { id: randomUUID(), name: "The 50th" };
    await db
      .insert(shoppingList)
      .values(Array.from({ length: 49 }, (_, n) => ({ householdId, name: `List ${n}` })));

    const copies = await Promise.all(
      Array.from({ length: 10 }, () => owner.api.shopping.lists.$post({ json: last })),
    );

    expect(copies.map(({ status }) => status)).toEqual(Array(10).fill(201));
  });

  it("stop a list at 500 items when several are added at the same moment", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const { id: listId } = await listOf(owner);
    await db
      .insert(shoppingItem)
      .values(Array.from({ length: 499 }, (_, n) => ({ listId, name: `Item ${n}` })));

    const added = await Promise.all(
      Array.from({ length: 10 }, () =>
        owner.api.shopping.lists[":listId"].items.$post({
          param: { listId },
          json: { name: "One more" },
        }),
      ),
    );

    expect(added.filter(({ status }) => status === 201)).toHaveLength(1);
  });
});
