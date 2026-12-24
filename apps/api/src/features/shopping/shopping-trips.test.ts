// A shopping trip, through the API and the shopping service with a push recorder: starting and
// ending one, the housemates' pushes and what's new for the shopper (shopping-trips.ts, rules 1-8).
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { db } from "../../db/db.ts";
import type { PushMessage, PushTarget } from "../../lib/push.ts";
import * as householdsService from "../households/households.service.ts";
import * as shoppingService from "./shopping.service.ts";
import { shoppingTrip } from "./shopping.table.ts";
import { errorCode, householdWith, json, signUp, type TestUser } from "../../../test/harness.ts";

async function listOf(person: TestUser, name = "Groceries") {
  const { list } = await json(await person.api.shopping.lists.$post({ json: { name } }), 201);
  return list;
}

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

async function add(person: TestUser, listId: string, name: string) {
  const items = person.api.shopping.lists[":listId"].items;
  const { item } = await json(await items.$post({ param: { listId }, json: { name } }), 201);
  return item;
}

async function tick(person: TestUser, listId: string, itemId: string) {
  const item = person.api.shopping.lists[":listId"].items[":itemId"];
  await json(await item.$patch({ param: { listId, itemId }, json: { checked: true } }), 200);
}

/** A run of the scheduler once what was added so far has settled */
function settled() {
  return Temporal.Now.instant().add({ seconds: 30 });
}

/** A shopper out for Groceries, with phones on for both them and their housemate */
async function outShopping() {
  const shopper = await signUp("Sam Shopper");
  const housemate = await signUp("Hannah Home");
  await householdWith(shopper, housemate);
  const { list } = await json(
    await shopper.api.shopping.lists.$post({ json: { name: "Groceries" } }),
    201,
  );
  const shopperPhone = await turnOn(shopper);
  const housematePhone = await turnOn(housemate);
  const push = recorder();
  const trip = await shoppingService.startTrip(
    shopper.id,
    list.id,
    { id: randomUUID() },
    push.send,
  );
  push.sent.length = 0;
  return { shopper, housemate, list, trip, shopperPhone, housematePhone, push };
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
      await housemate.api.shopping.lists[":listId"]["clear-checked"].$post({ param, json: {} }),
      200,
    );
    expect(await currentTrip(shopper, list.id)).not.toBeNull();

    await json(
      await shopper.api.shopping.lists[":listId"]["clear-checked"].$post({ param, json: {} }),
      200,
    );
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

// The scheduler looks at every trip in the database, so each test checks its own shopper's phone
describe("telling the shopper what's new", () => {
  it("tells them what housemates added, not what they added themselves", async () => {
    const { shopper, housemate, list, trip, shopperPhone, housematePhone, push } =
      await outShopping();
    await add(shopper, list.id, "Bread");
    await add(housemate, list.id, "oat milk");
    await add(housemate, list.id, "eggs");

    await shoppingService.tellShoppersWhatsNew(settled(), push.send);

    expect(push.to(housematePhone)).toEqual([]);
    expect(push.to(shopperPhone).map((s) => s.message)).toEqual([
      {
        title: "New on Groceries",
        body: "Oat milk and eggs · from Hannah",
        url: `/lists/${list.id}`,
        tag: `shopping-new-${trip.id}`,
        renotify: true,
      },
    ]);
  });

  it("tells each shopper only about their own list", async () => {
    const first = await outShopping();
    const second = await outShopping();
    await add(first.housemate, first.list.id, "oat milk");
    await add(second.housemate, second.list.id, "eggs");

    await shoppingService.tellShoppersWhatsNew(settled(), first.push.send);

    const told = (phone: string) => first.push.to(phone).map((s) => s.message.body);
    expect(told(first.shopperPhone)).toEqual(["Oat milk · from Hannah"]);
    expect(told(second.shopperPhone)).toEqual(["Eggs · from Hannah"]);
  });

  it("waits for a burst to settle, and tells it once", async () => {
    const { housemate, list, shopperPhone, push } = await outShopping();
    await add(housemate, list.id, "oat milk");

    await shoppingService.tellShoppersWhatsNew(Temporal.Now.instant(), push.send);
    expect(push.to(shopperPhone)).toEqual([]);

    await shoppingService.tellShoppersWhatsNew(settled(), push.send);
    await shoppingService.tellShoppersWhatsNew(settled(), push.send);
    expect(push.to(shopperPhone)).toHaveLength(1);
  });

  it("replaces the last telling with everything new so far", async () => {
    const { housemate, list, trip, shopperPhone, push } = await outShopping();
    await add(housemate, list.id, "oat milk");
    await shoppingService.tellShoppersWhatsNew(settled(), push.send);
    // The mark the first run left sits a little ahead of now; the next add lands after it
    await db
      .update(shoppingTrip)
      .set({ toldShopperUntil: Temporal.Now.instant().subtract({ seconds: 1 }) })
      .where(eq(shoppingTrip.id, trip.id));
    await add(housemate, list.id, "eggs");

    await shoppingService.tellShoppersWhatsNew(settled(), push.send);

    expect(push.to(shopperPhone).map((s) => [s.message.tag, s.message.body])).toEqual([
      [`shopping-new-${trip.id}`, "Oat milk · from Hannah"],
      [`shopping-new-${trip.id}`, "Oat milk and eggs · from Hannah"],
    ]);
  });

  it("leaves out what's been ticked", async () => {
    const { shopper, housemate, list, shopperPhone, push } = await outShopping();
    const milk = await add(housemate, list.id, "oat milk");
    await tick(shopper, list.id, milk.id);

    await shoppingService.tellShoppersWhatsNew(settled(), push.send);

    expect(push.to(shopperPhone)).toEqual([]);
  });

  it("tells nothing once the trip has ended", async () => {
    const { shopper, housemate, list, shopperPhone, push } = await outShopping();
    await add(housemate, list.id, "oat milk");
    await shoppingService.endTrip(shopper.id, list.id, push.send);
    push.sent.length = 0;

    await shoppingService.tellShoppersWhatsNew(settled(), push.send);

    expect(push.to(shopperPhone)).toEqual([]);
  });

  it("tells nothing to a shopper who left the household", async () => {
    const { shopper, housemate, list, shopperPhone, push } = await outShopping();
    await add(housemate, list.id, "oat milk");
    await householdsService.leaveHousehold(shopper.id);

    await shoppingService.tellShoppersWhatsNew(settled(), push.send);

    expect(push.to(shopperPhone)).toEqual([]);
  });
});

describe("done shopping, for the housemates", () => {
  it("tells them how it went when the shopper clears what they got", async () => {
    const { shopper, housemate, list, shopperPhone, housematePhone, push } = await outShopping();
    const bread = await add(housemate, list.id, "Bread");
    await add(housemate, list.id, "oat milk");
    await tick(shopper, list.id, bread.id);

    await shoppingService.clearCheckedItems(shopper.id, list.id, { send: push.send });

    expect(push.to(shopperPhone)).toEqual([]);
    expect(push.to(housematePhone).map((s) => s.message)).toEqual([
      {
        title: "Sam is done shopping",
        body: "Still on Groceries: oat milk. Got 1 thing.",
        url: `/lists/${list.id}`,
        tag: `shopping-trip-${list.id}`,
      },
    ]);
  });

  it("counts only what the shopper ticked on the trip", async () => {
    const { shopper, housemate, list, housematePhone, push } = await outShopping();
    const bread = await add(housemate, list.id, "Bread");
    const salt = await add(housemate, list.id, "Salt");
    // Found at home: the housemate's tick isn't something the shopper got
    await tick(housemate, list.id, salt.id);
    await tick(shopper, list.id, bread.id);

    await shoppingService.clearCheckedItems(shopper.id, list.id, { send: push.send });

    expect(push.to(housematePhone).map((s) => s.message.body)).toEqual([
      "Got the 1 thing on Groceries.",
    ]);
  });

  it("tells them when the shopper ends the trip, counting what's ticked", async () => {
    const { shopper, housemate, list, housematePhone, push } = await outShopping();
    const bread = await add(housemate, list.id, "Bread");
    await tick(shopper, list.id, bread.id);

    await shoppingService.endTrip(shopper.id, list.id, push.send);

    expect(push.to(housematePhone).map((s) => s.message.body)).toEqual([
      "Got the 1 thing on Groceries.",
    ]);
  });

  it("tells nobody when a housemate ends the shopper's trip", async () => {
    const { housemate, list, push } = await outShopping();

    await shoppingService.endTrip(housemate.id, list.id, push.send);

    expect(push.sent).toEqual([]);
  });

  it("tells nobody about a trip that told nobody it started", async () => {
    const { shopper, list, push } = await outShopping();
    await shoppingService.endTrip(shopper.id, list.id, push.send);
    // Going again within half an hour starts quietly
    await shoppingService.startTrip(shopper.id, list.id, { id: randomUUID() }, push.send);
    push.sent.length = 0;

    await shoppingService.endTrip(shopper.id, list.id, push.send);

    expect(push.sent).toEqual([]);
  });

  it("counts what was ticked before clearing it, with what's left", async () => {
    const { shopper, housemate, list, housematePhone, push } = await outShopping();
    const bread = await add(housemate, list.id, "Bread");
    const eggs = await add(housemate, list.id, "Eggs");
    await add(housemate, list.id, "Oat milk");
    await tick(shopper, list.id, bread.id);
    await tick(shopper, list.id, eggs.id);

    const removed = await shoppingService.clearCheckedItems(shopper.id, list.id, {
      send: push.send,
    });

    expect(removed).toBe(2);
    expect(push.to(housematePhone).map((s) => s.message.body)).toEqual([
      "Still on Groceries: Oat milk. Got 2 things.",
    ]);
  });
});

/** A sender whose push service always fails */
async function down(): Promise<never> {
  throw new Error("The push service is down");
}

describe("a push service that's down", () => {
  it("still starts the trip", async () => {
    const { shopper, housemate, list } = await tripSetup();
    await turnOn(housemate);

    const trip = await shoppingService.startTrip(shopper.id, list.id, { id: randomUUID() }, down);

    expect((await currentTrip(housemate, list.id))?.id).toBe(trip.id);
  });

  it("still ends the trip and clears what was got", async () => {
    const { shopper, housemate, list } = await outShopping();
    const bread = await add(housemate, list.id, "Bread");
    await tick(shopper, list.id, bread.id);

    expect(await shoppingService.clearCheckedItems(shopper.id, list.id, { send: down })).toBe(1);

    expect(await currentTrip(housemate, list.id)).toBeNull();
  });
});
