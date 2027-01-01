import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { db } from "../../db/db.ts";
import * as householdsService from "../households/households.service.ts";
import * as shoppingService from "./shopping.service.ts";
import { shoppingTrip, shoppingTripStay } from "./shopping.table.ts";
import { errorCode, householdWith, json, signUp } from "../../../test/harness.ts";
import {
  add,
  currentTrip,
  listOf,
  outShopping,
  outTogether,
  recorder,
  settled,
  tick,
  tripSetup,
  turnOn,
} from "../../../test/trip-setup.ts";

async function tripsOf(listId: string) {
  return (await db.select().from(shoppingTrip).where(eq(shoppingTrip.listId, listId))).map(
    ({ id }) => id,
  );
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

  it("are deleted a month after they started, when the next one starts on that list", async () => {
    const { shopper, list } = await tripSetup();
    const other = await listOf(shopper, "Drugstore");
    const tripOn = async (listId: string, daysAgo: number) => {
      const id = randomUUID();
      await shoppingService.startTrip(shopper.id, listId, { id });
      await shoppingService.endTrip(shopper.id, listId);
      const startedAt = Temporal.Now.instant().subtract({ hours: 24 * daysAgo });
      await db.update(shoppingTrip).set({ startedAt }).where(eq(shoppingTrip.id, id));
      return id;
    };
    const recent = await tripOn(list.id, 29);
    await tripOn(list.id, 31);
    const elsewhere = await tripOn(other.id, 31);

    const next = randomUUID();
    await shoppingService.startTrip(shopper.id, list.id, { id: next });

    expect((await tripsOf(list.id)).toSorted()).toEqual([recent, next].toSorted());
    expect(await tripsOf(other.id)).toEqual([elsewhere]);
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

describe("telling the shopper what's new", () => {
  it("tells them what housemates added, not what they added themselves", async () => {
    const { shopper, housemate, list, trip, shopperPhone, housematePhone, push } =
      await outShopping();
    await add(shopper, list.id, "Bread");
    await add(housemate, list.id, "oat milk");
    await add(housemate, list.id, "eggs");

    await shoppingService.tellShoppersWhatsNew(settled(), { send: push.send });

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

  it("tells each person on a trip what the others added since they joined", async () => {
    const { sam, noor, hannah, list, phones, push } = await outTogether();
    await add(hannah, list.id, "oat milk");
    await add(sam, list.id, "eggs");
    push.sent.length = 0;

    await shoppingService.tellShoppersWhatsNew(settled(), { send: push.send });

    const told = (phone: string) => push.to(phone).map((s) => s.message.body);
    expect(told(phones.sam)).toEqual(["Oat milk · from Hannah"]);
    expect(told(phones.noor)).toEqual(["Oat milk and eggs · from Hannah and Sam"]);
    expect(told(phones.hannah)).toEqual([]);

    await shoppingService.endTrip(noor.id, list.id, push.send);
    push.sent.length = 0;
    await add(hannah, list.id, "tea");
    await shoppingService.tellShoppersWhatsNew(settled().add({ seconds: 30 }), { send: push.send });
    expect(told(phones.noor)).toEqual([]);
  });

  it("tells each shopper only about their own list", async () => {
    const first = await outShopping();
    const second = await outShopping();
    await add(first.housemate, first.list.id, "oat milk");
    await add(second.housemate, second.list.id, "eggs");

    await shoppingService.tellShoppersWhatsNew(settled(), { send: first.push.send });

    const told = (phone: string) => first.push.to(phone).map((s) => s.message.body);
    expect(told(first.shopperPhone)).toEqual(["Oat milk · from Hannah"]);
    expect(told(second.shopperPhone)).toEqual(["Eggs · from Hannah"]);
  });

  it("waits for a burst to settle, and tells it once", async () => {
    const { housemate, list, shopperPhone, push } = await outShopping();
    await add(housemate, list.id, "oat milk");

    await shoppingService.tellShoppersWhatsNew(Temporal.Now.instant(), { send: push.send });
    expect(push.to(shopperPhone)).toEqual([]);

    await shoppingService.tellShoppersWhatsNew(settled(), { send: push.send });
    await shoppingService.tellShoppersWhatsNew(settled(), { send: push.send });
    expect(push.to(shopperPhone)).toHaveLength(1);
  });

  it("replaces the last telling with everything new so far", async () => {
    const { housemate, list, trip, shopperPhone, push } = await outShopping();
    await add(housemate, list.id, "oat milk");
    await shoppingService.tellShoppersWhatsNew(settled(), { send: push.send });
    await db
      .update(shoppingTripStay)
      .set({ toldUntil: Temporal.Now.instant().subtract({ seconds: 1 }) })
      .where(eq(shoppingTripStay.tripId, trip.id));
    await add(housemate, list.id, "eggs");

    await shoppingService.tellShoppersWhatsNew(settled(), { send: push.send });

    expect(push.to(shopperPhone).map((s) => [s.message.tag, s.message.body])).toEqual([
      [`shopping-new-${trip.id}`, "Oat milk · from Hannah"],
      [`shopping-new-${trip.id}`, "Oat milk and eggs · from Hannah"],
    ]);
  });

  it("leaves out what's been ticked", async () => {
    const { shopper, housemate, list, shopperPhone, push } = await outShopping();
    const milk = await add(housemate, list.id, "oat milk");
    await tick(shopper, list.id, milk.id);

    await shoppingService.tellShoppersWhatsNew(settled(), { send: push.send });

    expect(push.to(shopperPhone)).toEqual([]);
  });

  it("tells nothing once the trip has ended", async () => {
    const { shopper, housemate, list, shopperPhone, push } = await outShopping();
    await add(housemate, list.id, "oat milk");
    await shoppingService.endTrip(shopper.id, list.id, push.send);
    push.sent.length = 0;

    await shoppingService.tellShoppersWhatsNew(settled(), { send: push.send });

    expect(push.to(shopperPhone)).toEqual([]);
  });

  it("tells nothing to a shopper who left the household", async () => {
    const { shopper, housemate, list, shopperPhone, push } = await outShopping();
    await add(housemate, list.id, "oat milk");
    await householdsService.leaveHousehold(shopper.id);

    await shoppingService.tellShoppersWhatsNew(settled(), { send: push.send });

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
