// Buy again through the item routes: what ticking, unticking, editing, deleting and clearing an
// item does to its purchase (bought-items.ts), and what GET /api/shopping/history sends.
import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { db } from "../../db/db.ts";
import { shoppingPurchase } from "./shopping.table.ts";
import { errorCode, householdWith, json, signUp, type TestUser } from "../../../test/harness.ts";

/** A fresh list for the person, with shorthand for adding, ticking, renaming and clearing */
async function shop(person: TestUser, name = "Groceries") {
  const { list } = await json(await person.api.shopping.lists.$post({ json: { name } }), 201);
  const items = person.api.shopping.lists[":listId"].items;
  return {
    id: list.id,
    add: async (itemName: string, id: string = randomUUID(), quantity?: string) =>
      (
        await json(
          await items.$post({
            param: { listId: list.id },
            json: { id, name: itemName, ...(quantity !== undefined && { quantity }) },
          }),
          201,
        )
      ).item,
    patch: (
      itemId: string,
      change: { name?: string; quantity?: string | null; checked?: boolean },
    ) => items[":itemId"].$patch({ param: { listId: list.id, itemId }, json: change }),
    clear: () =>
      person.api.shopping.lists[":listId"]["clear-checked"].$post({
        param: { listId: list.id },
        json: {},
      }),
    removeList: () => person.api.shopping.lists[":listId"].$delete({ param: { listId: list.id } }),
  };
}

async function historyOf(person: TestUser) {
  return (await json(await person.api.shopping.history.$get(), 200)).items;
}

describe("buy again", () => {
  it("records what's ticked off, and outlives the cart", async () => {
    const owner = await signUp();
    const member = await signUp();
    await householdWith(owner, member);
    const list = await shop(owner);

    const milk = await list.add("Milk", undefined, "2");
    await list.add("Bread");
    expect(await historyOf(owner)).toEqual([]);

    await json(await list.patch(milk.id, { checked: true }), 200);
    await json(await list.clear(), 200);

    const history = await historyOf(member);
    expect(history).toEqual([
      {
        name: "Milk",
        quantity: "2",
        trips: 1,
        firstBoughtAt: expect.any(String) as unknown,
        lastBoughtAt: expect.any(String) as unknown,
        listIds: [list.id],
        pairedWith: [],
      },
    ]);
  });

  it("takes a purchase back when the item is unticked, and follows name and quantity edits", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const list = await shop(owner);
    const item = await list.add("Mlik", undefined, "2");

    await json(await list.patch(item.id, { checked: true }), 200);
    await json(await list.patch(item.id, { name: "Milk", quantity: "3" }), 200);
    expect(await historyOf(owner)).toMatchObject([{ name: "Milk", quantity: "3" }]);

    await json(await list.patch(item.id, { checked: false }), 200);
    expect(await historyOf(owner)).toEqual([]);
  });

  it("records a tick and a rename sent together under the new name", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const list = await shop(owner);
    const item = await list.add("Mlik");

    await json(await list.patch(item.id, { checked: true, name: "Milk", quantity: "2" }), 200);
    expect(await historyOf(owner)).toMatchObject([{ name: "Milk", quantity: "2", trips: 1 }]);
  });

  it("keeps the first time when ticked again, under the name it has now", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const list = await shop(owner);
    const item = await list.add("Mlik");
    await json(await list.patch(item.id, { checked: true }), 200);
    const firstBought = Temporal.Now.instant()
      .subtract({ hours: 24 * 3 })
      .round({ smallestUnit: "millisecond" });
    await db
      .update(shoppingPurchase)
      .set({ boughtAt: firstBought })
      .where(eq(shoppingPurchase.id, item.id));

    // Ticked again without being unticked: the purchase follows the name but keeps its time
    await json(await list.patch(item.id, { name: "Milk" }), 200);
    await json(await list.patch(item.id, { checked: true }), 200);
    const history = await historyOf(owner);
    expect(history).toMatchObject([{ name: "Milk", trips: 1 }]);
    expect(Temporal.Instant.from(history[0]?.lastBoughtAt ?? "").equals(firstBought)).toBe(true);

    // Unticking takes it back, so ticking afterwards is a new purchase, still one entry
    await json(await list.patch(item.id, { checked: false }), 200);
    await json(await list.patch(item.id, { checked: true }), 200);
    const after = await historyOf(owner);
    expect(after).toMatchObject([{ name: "Milk", trips: 1 }]);
    expect(Temporal.Instant.from(after[0]?.lastBoughtAt ?? "").equals(firstBought)).toBe(false);
  });

  it("keeps a ticked item that's deleted or cleared from the list", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const list = await shop(owner);
    const milk = await list.add("Milk");
    const bread = await list.add("Bread");
    await json(await list.patch(milk.id, { checked: true }), 200);
    await json(await list.patch(bread.id, { checked: true }), 200);

    const items = owner.api.shopping.lists[":listId"].items;
    const removed = await items[":itemId"].$delete({ param: { listId: list.id, itemId: milk.id } });
    expect(removed.status).toBe(204);
    expect(await json(await list.clear(), 200)).toEqual({ removed: 1 });

    expect((await historyOf(owner)).map(({ name }) => name).toSorted()).toEqual(["Bread", "Milk"]);
  });

  it("records nothing when an item that isn't ticked is edited", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const list = await shop(owner);
    const item = await list.add("Mlik");

    await json(await list.patch(item.id, { name: "Milk", quantity: "2" }), 200);
    expect(await historyOf(owner)).toEqual([]);
  });

  it("leaves another household's purchase with the same item id alone", async () => {
    const owner = await signUp();
    const outsider = await signUp();
    await householdWith(owner);
    const theirHousehold = await householdWith(outsider);
    const itemId = randomUUID();
    const boughtAt = Temporal.Now.instant().subtract({ hours: 24 });
    // Their item has since been cleared, so the id is free on the lists but not in purchases
    await db.insert(shoppingPurchase).values({
      id: itemId,
      householdId: theirHousehold.id,
      name: "Caviar",
      quantity: "1",
      boughtAt,
    });
    const theirsBefore = await historyOf(outsider);

    const list = await shop(owner);
    await list.add("Milk", itemId);
    await json(await list.patch(itemId, { checked: true }), 200);
    await json(await list.patch(itemId, { name: "Oat milk", quantity: "2" }), 200);
    await json(await list.patch(itemId, { checked: false }), 200);

    expect(await historyOf(outsider)).toEqual(theirsBefore);
    expect(theirsBefore).toMatchObject([{ name: "Caviar", quantity: "1" }]);
  });

  it("returns the most common quantity and tracks which lists an item was bought on", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const groceries = await shop(owner, "Groceries");
    const market = await shop(owner, "Market");

    const buy = async (
      target: Awaited<ReturnType<typeof shop>>,
      name: string,
      quantity?: string,
    ) => {
      const item = await target.add(name, undefined, quantity);
      await json(await target.patch(item.id, { checked: true }), 200);
    };

    // Milk: bought twice with "2" and once without quantity -> usual quantity is "2"
    await buy(groceries, "Milk", "2");
    await buy(groceries, "Milk", "2");
    await buy(market, "Milk");

    // Bread: bought twice without quantity and once with "2" -> usual quantity is null
    await buy(groceries, "Bread");
    await buy(groceries, "Bread");
    await buy(groceries, "Bread", "2");

    const history = await historyOf(owner);
    const milk = history.find((entry) => entry.name === "Milk");
    const bread = history.find((entry) => entry.name === "Bread");
    expect(milk?.quantity).toBe("2");
    expect(milk?.listIds.toSorted()).toEqual([groceries.id, market.id].toSorted());
    expect(bread?.quantity).toBeNull();
    expect(bread?.listIds).toEqual([groceries.id]);

    // Deleting a list keeps the purchase history and clears its list id
    expect((await market.removeList()).status).toBe(204);
    const afterDelete = await historyOf(owner);
    expect(afterDelete.find((entry) => entry.name === "Milk")?.listIds).toEqual([groceries.id]);
  });

  it("detects items often bought on the same trip without pairing ubiquitous staples", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const list = await shop(owner);
    const now = Temporal.Now.instant();

    const buyOnDay = async (daysAgo: number, names: string[]) => {
      for (const name of names) {
        const item = await list.add(name);
        await json(await list.patch(item.id, { checked: true }), 200);
        await db
          .update(shoppingPurchase)
          .set({ boughtAt: now.subtract({ hours: 24 * daysAgo }) })
          .where(eq(shoppingPurchase.id, item.id));
      }
    };

    // 6 trips: Milk on every trip; Pasta + Passata together on 2 trips
    await buyOnDay(1, ["Milk", "Pasta", "Passata"]);
    await buyOnDay(8, ["Milk", "Pasta", "Passata"]);
    await buyOnDay(15, ["Milk", "Bread"]);
    await buyOnDay(22, ["Milk", "Eggs"]);
    await buyOnDay(29, ["Milk", "Apples"]);
    await buyOnDay(36, ["Milk", "Cheese"]);

    const history = await historyOf(owner);
    const byName = new Map(history.map((entry) => [entry.name, entry]));
    expect(byName.get("Passata")?.pairedWith).toEqual(["Pasta"]);
    expect(byName.get("Pasta")?.pairedWith).toEqual(["Passata"]);
    // Milk is bought on every trip (lift = 1), so it doesn't pair with Pasta
    expect(byName.get("Milk")?.pairedWith).toEqual([]);
  });

  it("forgets named items from history for this household only", async () => {
    const owner = await signUp();
    const outsider = await signUp();
    await householdWith(owner);
    await householdWith(outsider);
    const myList = await shop(owner);
    const theirList = await shop(outsider);

    for (const name of ["Paint roller", "paint roller", "Milk"]) {
      const item = await myList.add(name);
      await json(await myList.patch(item.id, { checked: true }), 200);
    }
    const theirs = await theirList.add("Paint roller");
    await json(await theirList.patch(theirs.id, { checked: true }), 200);

    const forgot = await owner.api.shopping.history.forget.$post({
      json: { names: ["Paint roller"] },
    });
    expect(await json(forgot, 200)).toEqual({ removed: 2 });
    expect((await historyOf(owner)).map(({ name }) => name)).toEqual(["Milk"]);
    // Outsider's history is untouched, and forgetting again is a safe no-op
    expect((await historyOf(outsider)).map(({ name }) => name)).toEqual(["Paint roller"]);
    const again = await owner.api.shopping.history.forget.$post({
      json: { names: ["Paint roller"] },
    });
    expect(await json(again, 200)).toEqual({ removed: 0 });

    const invalid = await owner.api.shopping.history.forget.$post({ json: { names: [] } });
    expect(await errorCode(invalid, 400)).toBe("INVALID_REQUEST");
  });

  it("counts one name once per day, whatever its case, spelled as last bought", async () => {
    const owner = await signUp();
    const household = await householdWith(owner);
    const list = await shop(owner);
    for (const name of ["milk", "Milk", "Eggs"]) {
      const item = await list.add(name);
      await json(await list.patch(item.id, { checked: true }), 200);
    }
    // Ticking again, or putting a cleared item back and ticking it, records nothing new
    const again = await list.add("Eggs");
    await json(await list.patch(again.id, { checked: true }), 200);
    await json(await list.clear(), 200);
    await list.add("Eggs", again.id);
    await json(await list.patch(again.id, { checked: true }), 200);

    const history = await historyOf(owner);
    expect(history.map(({ name, trips }) => ({ name, trips }))).toEqual([
      { name: "Eggs", trips: 1 },
      { name: "Milk", trips: 1 },
    ]);
    const rows = await db
      .select({ id: shoppingPurchase.id })
      .from(shoppingPurchase)
      .where(
        and(eq(shoppingPurchase.householdId, household.id), eq(shoppingPurchase.name, "Eggs")),
      );
    expect(rows).toHaveLength(2);
  });

  it("counts trips on different days and leaves out anything over a year old", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const list = await shop(owner);
    const now = Temporal.Now.instant();
    const boughtOn = async (name: string, daysAgo: number) => {
      const item = await list.add(name);
      await json(await list.patch(item.id, { checked: true }), 200);
      await db
        .update(shoppingPurchase)
        .set({ boughtAt: now.subtract({ hours: 24 * daysAgo }) })
        .where(eq(shoppingPurchase.id, item.id));
    };
    await boughtOn("Coffee", 1);
    await boughtOn("Coffee", 8);
    await boughtOn("Coffee", 15);
    await boughtOn("Tea", 2);
    await boughtOn("Tinsel", 400);

    const history = await historyOf(owner);
    expect(history.map(({ name, trips }) => ({ name, trips }))).toEqual([
      { name: "Coffee", trips: 3 },
      { name: "Tea", trips: 1 },
    ]);
    const coffee = history[0];
    const daysBetween = Temporal.Instant.from(coffee?.firstBoughtAt ?? "").until(
      Temporal.Instant.from(coffee?.lastBoughtAt ?? ""),
    );
    expect(Math.round(daysBetween.total("hours") / 24)).toBe(14);
  });

  it("stays inside the household", async () => {
    const owner = await signUp();
    const outsider = await signUp();
    await householdWith(owner);
    await householdWith(outsider);
    const list = await shop(owner);
    const item = await list.add("Milk");
    await json(await list.patch(item.id, { checked: true }), 200);

    expect(await historyOf(outsider)).toEqual([]);
    expect(await historyOf(owner)).toHaveLength(1);

    // Another household reusing the item's id can't take over or erase its purchase
    const theirs = await shop(outsider);
    await json(await list.clear(), 200);
    const copy = await theirs.add("Caviar", item.id);
    await json(await theirs.patch(copy.id, { checked: true }), 200);
    await json(await theirs.patch(copy.id, { checked: false }), 200);
    expect((await historyOf(owner)).map(({ name }) => name)).toEqual(["Milk"]);
    expect(await historyOf(outsider)).toEqual([]);
  });

  it("needs a household", async () => {
    const loner = await signUp();
    expect(await errorCode(await loner.api.shopping.history.$get(), 404)).toBe("NOT_IN_HOUSEHOLD");
    expect(
      await errorCode(
        await loner.api.shopping.history.forget.$post({ json: { names: ["Milk"] } }),
        404,
      ),
    ).toBe("NOT_IN_HOUSEHOLD");
  });
});
