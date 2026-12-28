// What the shopping trip tests share: a household with a list, phones, and a push recorder
import { randomUUID } from "node:crypto";

import * as shoppingService from "../src/features/shopping/shopping.service.ts";
import type { PushMessage, PushTarget } from "../src/lib/push.ts";
import { householdWith, json, signUp, type TestUser } from "./harness.ts";

export async function listOf(person: TestUser, name = "Groceries") {
  const { list } = await json(await person.api.shopping.lists.$post({ json: { name } }), 201);
  return list;
}

/** Subscribes a made-up device; returns its endpoint */
export async function turnOn(person: TestUser) {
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
export function recorder() {
  const sent: { endpoint: string; message: PushMessage }[] = [];
  const send = async (target: PushTarget, message: PushMessage) => {
    sent.push({ endpoint: target.endpoint, message });
    return "sent" as const;
  };
  return { sent, send, to: (endpoint: string) => sent.filter((s) => s.endpoint === endpoint) };
}

export async function currentTrip(person: TestUser, listId: string) {
  const { list } = await json(
    await person.api.shopping.lists[":listId"].$get({ param: { listId } }),
    200,
  );
  return list.trip;
}

export async function tripSetup() {
  const shopper = await signUp("Sam Shopper");
  const housemate = await signUp("Hannah Home");
  await householdWith(shopper, housemate);
  const list = await listOf(shopper, "Groceries");
  return { shopper, housemate, list };
}

export async function add(person: TestUser, listId: string, name: string) {
  const items = person.api.shopping.lists[":listId"].items;
  const { item } = await json(await items.$post({ param: { listId }, json: { name } }), 201);
  return item;
}

export async function tick(person: TestUser, listId: string, itemId: string) {
  const item = person.api.shopping.lists[":listId"].items[":itemId"];
  await json(await item.$patch({ param: { listId, itemId }, json: { checked: true } }), 200);
}

/** A run of the scheduler once what was added so far has settled */
export function settled() {
  return Temporal.Now.instant().add({ seconds: 30 });
}

/** A shopper out for Groceries, with phones on for both them and their housemate */
export async function outShopping() {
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

/** Sam and Noor out for Groceries together, with Hannah at home; every phone is on */
export async function outTogether() {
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
