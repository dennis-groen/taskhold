import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { db } from "../../db/db.ts";
import type { PushMessage, PushTarget } from "../../lib/push.ts";
import * as householdsService from "../households/households.service.ts";
import * as shoppingService from "./shopping.service.ts";
import { shoppingTrip } from "./shopping.table.ts";
import { doneShopping, namesInWords, newOnList } from "./trip-news.ts";
import { householdWith, json, signUp, type TestUser } from "../../../test/harness.ts";

describe("names in words", () => {
  it("joins up to three with and, then counts the rest", () => {
    expect(namesInWords(["Oat milk"])).toBe("Oat milk");
    expect(namesInWords(["Oat milk", "eggs"])).toBe("Oat milk and eggs");
    expect(namesInWords(["Oat milk", "eggs", "bread"])).toBe("Oat milk, eggs and bread");
    expect(namesInWords(["Oat milk", "eggs", "bread", "rice", "tea"])).toBe(
      "Oat milk, eggs, bread and 2 more",
    );
  });
});

describe("what's new on the list", () => {
  it("says what was added and who by", () => {
    expect(
      newOnList("Groceries", [
        { name: "oat milk", addedBy: "Hannah Home" },
        { name: "eggs", addedBy: "Hannah Home" },
      ]),
    ).toEqual({ title: "New on Groceries", body: "Oat milk and eggs · from Hannah" });
  });

  it("names two people who added things, and only says housemates for more", () => {
    const two = newOnList("Groceries", [
      { name: "Eggs", addedBy: "Hannah" },
      { name: "Tea", addedBy: "Noor" },
    ]);
    expect(two?.body).toBe("Eggs and Tea · from Hannah and Noor");
    const three = newOnList("Groceries", [
      { name: "Eggs", addedBy: "Hannah" },
      { name: "Tea", addedBy: "Noor" },
      { name: "Rice", addedBy: null },
    ]);
    expect(three?.body).toBe("Eggs, Tea and Rice · from your housemates");
  });

  it("is nothing when there's nothing new", () => {
    expect(newOnList("Groceries", [])).toBeNull();
  });
});

describe("done shopping", () => {
  it("puts what's still to get first, then what was got", () => {
    expect(doneShopping("Sam Shopper", "Groceries", 8, ["oat milk", "eggs"])).toEqual({
      title: "Sam is done shopping",
      body: "Still on Groceries: oat milk and eggs. Got 8 things.",
    });
    expect(doneShopping("Sam", "Groceries", 1, []).body).toBe(
      "Got everything on Groceries (1 thing).",
    );
    expect(doneShopping("Sam", "Groceries", 0, ["oat milk"]).body).toBe(
      "Still on Groceries: oat milk. Nothing ticked off.",
    );
    expect(doneShopping(null, "Groceries", 0, [])).toEqual({
      title: "Someone is done shopping",
      body: "Nothing left on Groceries.",
    });
  });

  it("cuts long names short so the lock screen keeps the point", () => {
    const { body } = doneShopping("Sam", "Saturday BBQ at the allotment", 2, [
      "Extra mature cheddar, the big block from the deli",
    ]);
    expect(body).toBe(
      "Still on Saturday BBQ at the all…: Extra mature cheddar, the b…. Got 2 things.",
    );
  });
});

/** A push sender that records what it would send */
function recorder() {
  const sent: { endpoint: string; message: PushMessage }[] = [];
  const send = async (target: PushTarget, message: PushMessage) => {
    sent.push({ endpoint: target.endpoint, message });
    return "sent" as const;
  };
  return { sent, send, to: (endpoint: string) => sent.filter((s) => s.endpoint === endpoint) };
}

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

    await shoppingService.clearCheckedItems(shopper.id, list.id, push.send);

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

    await shoppingService.clearCheckedItems(shopper.id, list.id, push.send);

    expect(push.to(housematePhone).map((s) => s.message.body)).toEqual([
      "Got everything on Groceries (1 thing).",
    ]);
  });

  it("tells them when the shopper ends the trip, counting what's ticked", async () => {
    const { shopper, housemate, list, housematePhone, push } = await outShopping();
    const bread = await add(housemate, list.id, "Bread");
    await tick(shopper, list.id, bread.id);

    await shoppingService.endTrip(shopper.id, list.id, push.send);

    expect(push.to(housematePhone).map((s) => s.message.body)).toEqual([
      "Got everything on Groceries (1 thing).",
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
});
