// Several people on one shopping trip: joining, leaving, clearing and what each is told
// (shopping-trips.ts), and what an app from before it sees.
import { randomUUID } from "node:crypto";
import { setTimeout } from "node:timers/promises";

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { app } from "../../app.ts";
import { db, transaction } from "../../db/db.ts";
import { user } from "../auth/auth.table.ts";
import * as householdsService from "../households/households.service.ts";
import * as shoppingService from "./shopping.service.ts";
import { shoppingItem, shoppingPurchase, shoppingTripStay } from "./shopping.table.ts";
import { errorCode, householdWith, json, signUp, type TestUser } from "../../../test/harness.ts";
import {
  add,
  currentTrip,
  listOf,
  outShopping,
  recorder,
  settled,
  tick,
  tripSetup,
  turnOn,
} from "../../../test/trip-setup.ts";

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
