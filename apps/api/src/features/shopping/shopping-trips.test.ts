// A shopping trip, through the API and the shopping service with a push recorder: starting, joining
// and leaving one, the housemates' pushes and what's new for the shoppers (shopping-trips.ts,
// rules 1-8).
import { randomUUID } from "node:crypto";
import { setTimeout } from "node:timers/promises";

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { app } from "../../app.ts";
import { db, transaction } from "../../db/db.ts";
import type { PushMessage, PushTarget } from "../../lib/push.ts";
import { user } from "../auth/auth.table.ts";
import * as householdsService from "../households/households.service.ts";
import * as shoppingService from "./shopping.service.ts";
import {
  shoppingItem,
  shoppingPurchase,
  shoppingTrip,
  shoppingTripStay,
} from "./shopping.table.ts";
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
    await shoppingService.startTrip(shopper.id, list.id, { id: randomUUID() }, push.send);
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

  it("aren't ended by a housemate who isn't on them", async () => {
    const { shopper, housemate, list } = await tripSetup();
    const push = recorder();
    await shoppingService.startTrip(shopper.id, list.id, { id: randomUUID() }, push.send);
    const param = { listId: list.id };

    const housemateEnds = housemate.api.shopping.lists[":listId"].trip;
    expect((await housemateEnds.$delete({ param })).status).toBe(204);
    expect(await currentTrip(housemate, list.id)).not.toBeNull();

    const shopperEnds = shopper.api.shopping.lists[":listId"].trip;
    expect((await shopperEnds.$delete({ param })).status).toBe(204);
    expect(await currentTrip(housemate, list.id)).toBeNull();
    expect((await shopperEnds.$delete({ param })).status).toBe(204);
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

/** Sam and Noor out for Groceries together, with Hannah at home; every phone is on */
async function outTogether() {
  const sam = await signUp("Sam Shopper");
  const noor = await signUp("Noor Out");
  const hannah = await signUp("Hannah Home");
  await householdWith(sam, noor, hannah);
  const list = await listOf(sam);
  const phones = {
    sam: await turnOn(sam),
    noor: await turnOn(noor),
    hannah: await turnOn(hannah),
  };
  const push = recorder();
  const trip = await shoppingService.startTrip(sam.id, list.id, { id: randomUUID() }, push.send);
  await shoppingService.startTrip(noor.id, list.id, { id: randomUUID() }, push.send);
  return { sam, noor, hannah, list, trip, phones, push };
}

async function whoIsOut(person: TestUser, listId: string) {
  return (await currentTrip(person, listId))?.shoppers.map((shopper) => shopper.name) ?? [];
}

describe("shopping together", () => {
  it("puts the second person who goes shopping on the same trip, telling nobody", async () => {
    const { hannah, list, trip, push } = await outTogether();

    const seen = await currentTrip(hannah, list.id);

    expect(seen?.id).toBe(trip.id);
    expect(seen?.shoppers.map((shopper) => shopper.name)).toEqual(["Sam Shopper", "Noor Out"]);
    expect(push.sent.map((s) => s.message.title)).toEqual([
      "Sam is going shopping",
      "Sam is going shopping",
    ]);
  });

  it("makes one trip when two people go at the same moment", async () => {
    const { shopper, housemate, list } = await tripSetup();
    const push = recorder();

    const trips = await Promise.all(
      [shopper, housemate].map((person) =>
        shoppingService.startTrip(person.id, list.id, { id: randomUUID() }, push.send),
      ),
    );

    expect(trips[0]?.id).toBe(trips[1]?.id);
    expect(await whoIsOut(shopper, list.id)).toHaveLength(2);
  });

  it("doesn't join again when a join arrives a second time after leaving", async () => {
    const { shopper, housemate, list } = await tripSetup();
    const push = recorder();
    await shoppingService.startTrip(shopper.id, list.id, { id: randomUUID() }, push.send);
    const id = randomUUID();
    await shoppingService.startTrip(housemate.id, list.id, { id }, push.send);
    await shoppingService.endTrip(housemate.id, list.id, push.send);

    await shoppingService.startTrip(housemate.id, list.id, { id }, push.send);
    expect(await whoIsOut(shopper, list.id)).toEqual(["Sam Shopper"]);

    // Tapping again is a new id, and joins
    await shoppingService.startTrip(housemate.id, list.id, { id: randomUUID() }, push.send);
    expect(await whoIsOut(shopper, list.id)).toEqual(["Sam Shopper", "Hannah Home"]);
  });

  it("can't be joined with someone else's id", async () => {
    const { hannah, list, trip, push } = await outTogether();

    await expect(
      shoppingService.startTrip(hannah.id, list.id, { id: trip.id }, push.send),
    ).rejects.toMatchObject({ code: "TRIP_ID_TAKEN" });
  });

  it("goes on for the others when one ends their trip, even when that is sent twice", async () => {
    const { sam, noor, list, push } = await outTogether();

    await shoppingService.endTrip(sam.id, list.id, push.send);
    await shoppingService.endTrip(sam.id, list.id, push.send);
    expect(await whoIsOut(noor, list.id)).toEqual(["Noor Out"]);

    await shoppingService.endTrip(noor.id, list.id, push.send);
    expect(await currentTrip(sam, list.id)).toBeNull();
  });

  it("ends when both leave at the same moment", async () => {
    const { sam, noor, list, phones, push } = await outTogether();
    push.sent.length = 0;

    await Promise.all(
      [sam, noor].map((person) => shoppingService.endTrip(person.id, list.id, push.send)),
    );

    expect(await currentTrip(sam, list.id)).toBeNull();
    expect(push.to(phones.hannah)).toHaveLength(1);
  });

  it("ends for everyone when one clears a list with everything ticked", async () => {
    const { sam, noor, hannah, list, phones, push } = await outTogether();
    const bread = await add(hannah, list.id, "Bread");
    const eggs = await add(hannah, list.id, "Eggs");
    await tick(sam, list.id, bread.id);
    await tick(noor, list.id, eggs.id);
    push.sent.length = 0;

    await shoppingService.clearCheckedItems(sam.id, list.id, {}, push.send);

    expect(await currentTrip(noor, list.id)).toBeNull();
    // Noor too: it says why the list emptied
    for (const phone of [phones.noor, phones.hannah]) {
      expect(push.to(phone).map((s) => s.message)).toMatchObject([
        { title: "Sam and Noor are done shopping", body: "Got all 2 things on Groceries." },
      ]);
    }
    expect(push.to(phones.sam)).toEqual([]);
  });

  it("goes on for the others when one clears with something still to get, and counts it all at the end", async () => {
    const { sam, noor, hannah, list, phones, push } = await outTogether();
    const bread = await add(hannah, list.id, "Bread");
    const eggs = await add(hannah, list.id, "Eggs");
    const milk = await add(hannah, list.id, "Oat milk");
    await tick(sam, list.id, bread.id);
    await tick(noor, list.id, eggs.id);
    push.sent.length = 0;

    await shoppingService.clearCheckedItems(sam.id, list.id, {}, push.send);
    expect(await whoIsOut(hannah, list.id)).toEqual(["Noor Out"]);
    expect(push.sent).toEqual([]);

    // Undo brings one back, ticked: still one thing got
    await shoppingService.addItem(sam.id, list.id, { id: bread.id, name: "Bread" });
    await tick(sam, list.id, bread.id);
    await tick(noor, list.id, milk.id);
    await shoppingService.clearCheckedItems(noor.id, list.id, {}, push.send);

    expect(push.to(phones.hannah).map((s) => s.message)).toMatchObject([
      { title: "Sam and Noor are done shopping", body: "Got all 3 things on Groceries." },
    ]);
  });

  it("doesn't count what someone ticked before joining or after leaving", async () => {
    const { shopper, housemate, list, push } = await outShopping();
    const phone = await turnOn(shopper);
    const salt = await add(housemate, list.id, "Salt");
    const tea = await add(housemate, list.id, "Tea");
    await tick(housemate, list.id, salt.id);
    await shoppingService.startTrip(housemate.id, list.id, { id: randomUUID() }, push.send);
    await shoppingService.endTrip(shopper.id, list.id, push.send);
    await tick(shopper, list.id, tea.id);

    await shoppingService.endTrip(housemate.id, list.id, push.send);

    expect(push.to(phone).map((s) => s.message.body)).toEqual(["Nothing left on Groceries."]);
  });

  it("takes someone who leaves the household off, and an empty trip doesn't block the next", async () => {
    const { sam, noor, hannah, list, push } = await outTogether();

    await householdsService.leaveHousehold(noor.id);
    expect(await whoIsOut(hannah, list.id)).toEqual(["Sam Shopper"]);
    await householdsService.leaveHousehold(sam.id);
    expect(await currentTrip(hannah, list.id)).toBeNull();

    await shoppingService.startTrip(hannah.id, list.id, { id: randomUUID() }, push.send);
    expect(await whoIsOut(hannah, list.id)).toEqual(["Hannah Home"]);
  });

  it("doesn't put someone back on it when they come back to the household", async () => {
    const { shopper: sam, housemate: noor, list } = await tripSetup();
    await shoppingService.startTrip(sam.id, list.id, { id: randomUUID() });
    await shoppingService.startTrip(noor.id, list.id, { id: randomUUID() });
    const { inviteCode } = await householdsService.removeMember(sam.id, noor.id);
    const accept = noor.api.households.invites[":code"].accept;
    await json(await accept.$post({ param: { code: inviteCode } }), 200);

    expect((await currentTrip(sam, list.id))?.shoppers).toMatchObject([{ id: sam.id }]);
    const again = await shoppingService.startTrip(noor.id, list.id, { id: randomUUID() });
    expect(again.shoppers).toMatchObject([{ id: sam.id }, { id: noor.id }]);
  });

  it("goes on for the others when the one who started it deletes their account", async () => {
    const { shopper: sam, housemate: noor, list } = await tripSetup();
    const { id } = await shoppingService.startTrip(sam.id, list.id, { id: randomUUID() });
    await shoppingService.startTrip(noor.id, list.id, { id: randomUUID() });

    await db.delete(user).where(eq(user.id, sam.id));

    expect(await currentTrip(noor, list.id)).toMatchObject({ id, shoppers: [{ id: noor.id }] });
  });

  it("keeps someone on who joined again before their clear arrived", async () => {
    const { shopper: sam, housemate: noor, list } = await tripSetup();
    await shoppingService.startTrip(noor.id, list.id, { id: randomUUID() });
    const first = await shoppingService.startTrip(sam.id, list.id, { id: randomUUID() });
    const joinedAt = first.shoppers.find((each) => each.id === sam.id)?.joinedAt.toString();
    await tick(sam, list.id, (await add(sam, list.id, "Milk")).id);
    await shoppingService.endTrip(sam.id, list.id);
    await shoppingService.startTrip(sam.id, list.id, { id: randomUUID() });

    expect(await shoppingService.clearCheckedItems(sam.id, list.id, { joinedAt })).toBe(1);
    expect((await currentTrip(sam, list.id))?.shoppers).toHaveLength(2);

    // The one they're on now, as the app got it
    const now = (await currentTrip(sam, list.id))?.shopper;
    const mine = (await currentTrip(sam, list.id))?.shoppers.find((each) => each.id === now?.id);
    await shoppingService.clearCheckedItems(sam.id, list.id, { joinedAt: mine?.joinedAt });
    expect(await currentTrip(sam, list.id)).toBeNull();
  });

  it("clears while someone's tick of the same item is on its way", async () => {
    const { shopper: sam, list } = await tripSetup();
    await shoppingService.startTrip(sam.id, list.id, { id: randomUUID() });
    const milk = await add(sam, list.id, "Milk");
    await tick(sam, list.id, milk.id);

    const clearing = await transaction(async (tx) => {
      // A tick, in the order it writes: the item, then the purchase, which refers to the list
      await tx.update(shoppingItem).set({ quantity: "2" }).where(eq(shoppingItem.id, milk.id));
      const cleared = shoppingService.clearCheckedItems(sam.id, list.id);
      // Long enough for the clear to hold the trip and wait for the item
      await setTimeout(300);
      await tx.insert(shoppingPurchase).values({
        id: randomUUID(),
        householdId: (await householdsService.getMembershipOf(sam.id))?.id ?? "",
        listId: list.id,
        name: "Milk",
      });
      return { cleared };
    });

    expect(await clearing.cleared).toBe(1);
  });

  it("can't be joined over and over", async () => {
    const { shopper: sam, housemate: noor, list } = await tripSetup();
    const { id } = await shoppingService.startTrip(sam.id, list.id, { id: randomUUID() });
    const left = Temporal.Now.instant();
    await db.insert(shoppingTripStay).values(
      Array.from({ length: 49 }, () => ({
        id: randomUUID(),
        tripId: id,
        userId: noor.id,
        leftAt: left,
      })),
    );

    const response = await noor.api.shopping.lists[":listId"].trip.$post({
      param: { listId: list.id },
      json: { id: randomUUID() },
    });
    expect(await errorCode(response, 409)).toBe("TRIP_FULL");
  });

  it("tells each of them what the others added since they joined", async () => {
    const { sam, noor, hannah, list, phones, push } = await outTogether();
    await add(hannah, list.id, "oat milk");
    await add(sam, list.id, "eggs");
    push.sent.length = 0;

    await shoppingService.tellShoppersWhatsNew(settled(), push.send);

    const told = (phone: string) => push.to(phone).map((s) => s.message.body);
    expect(told(phones.sam)).toEqual(["Oat milk · from Hannah"]);
    expect(told(phones.noor)).toEqual(["Oat milk and eggs · from Hannah and Sam"]);
    expect(told(phones.hannah)).toEqual([]);

    await shoppingService.endTrip(noor.id, list.id, push.send);
    push.sent.length = 0;
    await add(hannah, list.id, "tea");
    await shoppingService.tellShoppersWhatsNew(settled().add({ seconds: 30 }), push.send);
    expect(told(phones.noor)).toEqual([]);
  });
});

// An app from before trips could have several people reads only `shopper`, and takes the trip as its
// own when that's its person
describe("an app from before shopping together", () => {
  it("clears and leaves the trip for an app that doesn't say which stay it ends", async () => {
    const { shopper: sam, housemate: noor, list } = await tripSetup();
    await shoppingService.startTrip(noor.id, list.id, { id: randomUUID() });
    await shoppingService.startTrip(sam.id, list.id, { id: randomUUID() });
    await tick(sam, list.id, (await add(sam, list.id, "Milk")).id);
    await add(sam, list.id, "Bread");

    const response = await app.request(`/api/shopping/lists/${list.id}/clear-checked`, {
      method: "POST",
      headers: { cookie: sam.cookie, origin: "http://localhost:5173" },
    });

    expect(await response.json()).toEqual({ removed: 1 });
    expect((await currentTrip(noor, list.id))?.shoppers).toMatchObject([{ id: noor.id }]);
  });

  it("sees each person on the trip as its shopper, and the first one out from home", async () => {
    const { sam, noor, hannah, list, push } = await outTogether();

    expect((await currentTrip(sam, list.id))?.shopper?.id).toBe(sam.id);
    expect((await currentTrip(noor, list.id))?.shopper?.id).toBe(noor.id);
    expect((await currentTrip(hannah, list.id))?.shopper?.id).toBe(sam.id);

    await shoppingService.endTrip(sam.id, list.id, push.send);
    expect((await currentTrip(sam, list.id))?.shopper?.id).toBe(noor.id);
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
      .update(shoppingTripStay)
      .set({ toldUntil: Temporal.Now.instant().subtract({ seconds: 1 }) })
      .where(eq(shoppingTripStay.tripId, trip.id));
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

    await shoppingService.clearCheckedItems(shopper.id, list.id, {}, push.send);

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

    await shoppingService.clearCheckedItems(shopper.id, list.id, {}, push.send);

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

    const removed = await shoppingService.clearCheckedItems(shopper.id, list.id, {}, push.send);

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

    expect(await shoppingService.clearCheckedItems(shopper.id, list.id, {}, down)).toBe(1);

    expect(await currentTrip(housemate, list.id)).toBeNull();
  });
});
