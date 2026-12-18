import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { db } from "../../db/db.ts";
import type { PushMessage, PushTarget } from "../../lib/push.ts";
import * as shoppingService from "./shopping.service.ts";
import { shoppingItem, shoppingList, shoppingTrip } from "./shopping.table.ts";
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
      lists["clear-checked"].$post({ param }),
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

    const cleared = await owner.api.shopping.lists[":listId"]["clear-checked"].$post({ param });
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
});

/** Subscribes a made-up device; returns its endpoint */
async function turnOn(person: TestUser) {
  const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
  const response = await person.api.reminders.subscription.$put({
    json: {
      subscription: { endpoint, keys: { p256dh: "BPublicKey-x_1", auth: "secret_1" } },
      timeZone: "UTC",
    },
  });
  await json(response, 200);
  return endpoint;
}

/** A push sender that records what it would send */
function recorder() {
  const sent: { endpoint: string; message: PushMessage }[] = [];
  const send = async (target: PushTarget, message: PushMessage) => {
    sent.push({ endpoint: target.endpoint, message });
    return "sent" as const;
  };
  return { sent, send, to: (endpoint: string) => sent.filter((s) => s.endpoint === endpoint) };
}

async function currentTrip(person: TestUser, listId: string) {
  const { list } = await json(
    await person.api.shopping.lists[":listId"].$get({ param: { listId } }),
    200,
  );
  return list.trip;
}

async function tripSetup() {
  const shopper = await signUp("Sam Shopper");
  const housemate = await signUp("Hannah Home");
  await householdWith(shopper, housemate);
  const list = await listOf(shopper, "Groceries");
  return { shopper, housemate, list };
}

describe("shopping trips", () => {
  it("tell housemates with a phone, and not the shopper", async () => {
    const { shopper, housemate, list } = await tripSetup();
    const shopperPhone = await turnOn(shopper);
    const housematePhone = await turnOn(housemate);
    const push = recorder();

    await shoppingService.startTrip(shopper.id, list.id, { id: randomUUID() }, push.send);

    expect(push.to(shopperPhone)).toEqual([]);
    expect(push.to(housematePhone).map((s) => s.message)).toEqual([
      {
        title: "Sam is going shopping",
        body: "Need anything? Add it to Groceries.",
        url: `/lists/${list.id}`,
        tag: `shopping-trip-${list.id}`,
      },
    ]);
  });

  it("don't tell a housemate who turned shopping trips off", async () => {
    const { shopper, housemate, list } = await tripSetup();
    const housematePhone = await turnOn(housemate);
    await json(
      await housemate.api.reminders.settings.$patch({ json: { shoppingTrips: false } }),
      200,
    );
    const push = recorder();

    await shoppingService.startTrip(shopper.id, list.id, { id: randomUUID() }, push.send);

    expect(push.to(housematePhone)).toEqual([]);
  });

  it("don't tell again when started again within 30 minutes", async () => {
    const { shopper, housemate, list } = await tripSetup();
    await turnOn(housemate);
    const push = recorder();
    const first = await shoppingService.startTrip(
      shopper.id,
      list.id,
      { id: randomUUID() },
      push.send,
    );
    expect(push.sent).toHaveLength(1);

    await shoppingService.endTrip(shopper.id, list.id);
    await shoppingService.startTrip(shopper.id, list.id, { id: randomUUID() }, push.send);
    expect(push.sent).toHaveLength(1);

    // An hour on, it's news again
    await shoppingService.endTrip(shopper.id, list.id);
    await db
      .update(shoppingTrip)
      .set({ startedAt: Temporal.Now.instant().subtract({ hours: 1 }) })
      .where(eq(shoppingTrip.listId, list.id));
    await shoppingService.startTrip(shopper.id, list.id, { id: randomUUID() }, push.send);
    expect(push.sent).toHaveLength(2);
    expect(first.id).toBeTruthy();
  });

  it("give the first shopper's trip back when someone else starts one", async () => {
    const { shopper, housemate, list } = await tripSetup();
    const shopperPhone = await turnOn(shopper);
    await turnOn(housemate);
    const push = recorder();
    const first = await shoppingService.startTrip(
      shopper.id,
      list.id,
      { id: randomUUID() },
      push.send,
    );
    expect(push.sent).toHaveLength(1);

    const second = await shoppingService.startTrip(
      housemate.id,
      list.id,
      { id: randomUUID() },
      push.send,
    );

    expect(second.id).toBe(first.id);
    expect(second.shopper?.id).toBe(shopper.id);
    expect(push.sent).toHaveLength(1);
    expect(push.to(shopperPhone)).toEqual([]);
  });

  it("make one trip and one push when the same id is sent twice", async () => {
    const { shopper, housemate, list } = await tripSetup();
    await turnOn(housemate);
    const push = recorder();
    const id = randomUUID();

    const first = await shoppingService.startTrip(shopper.id, list.id, { id }, push.send);
    const again = await shoppingService.startTrip(shopper.id, list.id, { id }, push.send);

    expect(again.id).toBe(first.id);
    expect(push.sent).toHaveLength(1);
    const rows = await db.select().from(shoppingTrip).where(eq(shoppingTrip.listId, list.id));
    expect(rows).toHaveLength(1);

    // Another household can't use the id
    const other = await signUp();
    await householdWith(other);
    const otherList = await listOf(other);
    await expect(
      shoppingService.startTrip(other.id, otherList.id, { id }, push.send),
    ).rejects.toMatchObject({ code: "TRIP_ID_TAKEN" });
  });

  it("stop showing after 2 hours, and a new one can start", async () => {
    const { shopper, housemate, list } = await tripSetup();
    const push = recorder();
    await shoppingService.startTrip(shopper.id, list.id, { id: randomUUID() }, push.send);
    await db
      .update(shoppingTrip)
      .set({ startedAt: Temporal.Now.instant().subtract({ hours: 3 }) })
      .where(eq(shoppingTrip.listId, list.id));

    expect(await currentTrip(housemate, list.id)).toBeNull();
    const fresh = await shoppingService.startTrip(
      housemate.id,
      list.id,
      { id: randomUUID() },
      push.send,
    );
    expect(fresh.shopper?.id).toBe(housemate.id);
    expect((await currentTrip(shopper, list.id))?.id).toBe(fresh.id);
  });

  it("end when the shopper clears ticked items, but not when a housemate does", async () => {
    const { shopper, housemate, list } = await tripSetup();
    const push = recorder();
    await shoppingService.startTrip(shopper.id, list.id, { id: randomUUID() }, push.send);
    const param = { listId: list.id };

    await json(
      await housemate.api.shopping.lists[":listId"]["clear-checked"].$post({ param }),
      200,
    );
    expect(await currentTrip(shopper, list.id)).not.toBeNull();

    await json(await shopper.api.shopping.lists[":listId"]["clear-checked"].$post({ param }), 200);
    expect(await currentTrip(housemate, list.id)).toBeNull();
  });

  it("end when anyone ends them, and ending twice is fine", async () => {
    const { shopper, housemate, list } = await tripSetup();
    const push = recorder();
    await shoppingService.startTrip(shopper.id, list.id, { id: randomUUID() }, push.send);
    const trip = housemate.api.shopping.lists[":listId"].trip;
    const param = { listId: list.id };

    expect((await trip.$delete({ param })).status).toBe(204);
    expect(await currentTrip(shopper, list.id)).toBeNull();
    expect((await trip.$delete({ param })).status).toBe(204);
  });

  it("are not found from another household", async () => {
    const { list } = await tripSetup();
    const stranger = await signUp();
    await householdWith(stranger);
    const trip = stranger.api.shopping.lists[":listId"].trip;
    const param = { listId: list.id };

    expect(await errorCode(await trip.$post({ param, json: { id: randomUUID() } }), 404)).toBe(
      "LIST_NOT_FOUND",
    );
    expect(await errorCode(await trip.$delete({ param }), 404)).toBe("LIST_NOT_FOUND");
  });
});
