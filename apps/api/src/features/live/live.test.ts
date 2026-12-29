import { afterAll, describe, expect, it, vi } from "vitest";

import { announce, stopFeed } from "./live-changes.ts";
import { MAX_STREAMS_PER_USER } from "./live.service.ts";
import { errorCode, householdWith, json, signUp, type TestUser } from "../../../test/harness.ts";

afterAll(() => stopFeed());

/** A live stream as the app opens it, collecting the messages it receives */
async function openStream(person: TestUser) {
  const response = await person.api.live.$get();
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("text/event-stream");
  if (!response.body) throw new Error("No stream");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();

  const messages: string[] = [];
  let open = true;
  void (async () => {
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      let end;
      while ((end = buffer.indexOf("\n\n")) >= 0) {
        for (const line of buffer.slice(0, end).split("\n")) {
          if (line.startsWith("data: ")) messages.push(line.slice("data: ".length));
        }
        buffer = buffer.slice(end + 2);
      }
    }
    open = false;
  })();

  await until(() => messages.includes("ready"));
  return {
    /** Messages after "ready" */
    received: () => messages.slice(1),
    isOpen: () => open,
    close: () => reader.cancel(),
  };
}

async function until(condition: () => boolean) {
  await vi.waitUntil(condition, { timeout: 2_000, interval: 10 });
}

/**
 * What this person's stream has received, once a last message of their own reached it. Messages
 * arrive in the order they were announced, so any that shouldn't have come are there before it.
 * Its topic is one nothing here changes, or a stray message could pass for the last one.
 */
async function receivedByNow(person: TestUser, stream: Awaited<ReturnType<typeof openStream>>) {
  await announce({ userId: person.id, topic: "away" });
  await until(() => stream.received().includes("away"));
  return stream.received().filter((topic) => topic !== "away");
}

async function listOf(person: TestUser) {
  const { list } = await json(
    await person.api.shopping.lists.$post({ json: { name: "Food" } }),
    201,
  );
  return list;
}

describe("live updates", () => {
  it("tell the household what changed, and nobody else", async () => {
    const owner = await signUp();
    const member = await signUp();
    const outsider = await signUp();
    await householdWith(owner, member);
    await householdWith(outsider);
    const ownerStream = await openStream(owner);
    const outsiderStream = await openStream(outsider);

    const list = await listOf(member);
    await json(
      await member.api.shopping.lists[":listId"].items.$post({
        param: { listId: list.id },
        json: { name: "Secret item" },
      }),
      201,
    );
    await until(() => ownerStream.received().length === 2);
    expect(ownerStream.received()).toEqual(["shopping", "shopping"]);

    await json(
      await member.api.chores.$post({
        json: { name: "Bins", repeat: null, dueOn: null, assigneeId: null },
      }),
      201,
    );
    await until(() => ownerStream.received().includes("chores"));

    await json(
      await member.api["house-info"].$post({
        json: { kind: "code", fields: { label: "Alarm", code: "Secret 1234" } },
      }),
      201,
    );
    await until(() => ownerStream.received().includes("house-info"));

    expect(await receivedByNow(outsider, outsiderStream)).toEqual([]);
    // Topics only: what changed has to be fetched through the API
    expect(ownerStream.received().join()).not.toContain("Secret");
    await Promise.all([ownerStream.close(), outsiderStream.close()]);
  });

  it("send to-do changes only to the person's own devices", async () => {
    const owner = await signUp();
    const housemate = await signUp();
    await householdWith(owner, housemate);
    const phone = await openStream(owner);
    const laptop = await openStream(owner);
    const housemateStream = await openStream(housemate);

    await json(await owner.api.todos.$post({ json: { name: "Private" } }), 201);
    await until(() => phone.received().includes("todos") && laptop.received().includes("todos"));
    expect(await receivedByNow(housemate, housemateStream)).toEqual([]);
    await Promise.all([phone.close(), laptop.close(), housemateStream.close()]);
  });

  it("follow people into a household they join, and out of one they're removed from", async () => {
    const owner = await signUp();
    const newcomer = await signUp();
    const { inviteCode } = await householdWith(owner);
    const ownerStream = await openStream(owner);
    const newcomerStream = await openStream(newcomer);

    await json(
      await newcomer.api.households.invites[":code"].accept.$post({ param: { code: inviteCode } }),
      200,
    );
    await until(() => newcomerStream.received().includes("household"));
    await until(() => ownerStream.received().includes("household"));

    const list = await listOf(owner);
    await until(() => newcomerStream.received().includes("shopping"));

    await json(
      await owner.api.households.current.members[":userId"].$delete({
        param: { userId: newcomer.id },
      }),
      200,
    );
    // Once as a member of the household, once as the person who left it
    await until(() => newcomerStream.received().filter((m) => m === "household").length === 3);
    const before = newcomerStream.received();
    const renamed = await owner.api.shopping.lists[":listId"].$patch({
      param: { listId: list.id },
      json: { name: "After they left" },
    });
    expect(renamed.ok).toBe(true);
    await until(() => ownerStream.received().filter((m) => m === "shopping").length === 2);
    expect(await receivedByNow(newcomer, newcomerStream)).toEqual(before);
    await Promise.all([ownerStream.close(), newcomerStream.close()]);
  });

  it("end when the account is deleted", async () => {
    const person = await signUp();
    const stream = await openStream(person);
    expect((await person.api.viewer.$delete()).status).toBe(204);
    await until(() => !stream.isOpen());
  });

  it("reject extra streams from the same user with 429 until one closes", async () => {
    const person = await signUp();
    const other = await signUp();
    const streams = await Promise.all(
      Array.from({ length: MAX_STREAMS_PER_USER }, () => openStream(person)),
    );

    try {
      expect(await errorCode(await person.api.live.$get(), 429)).toBe("TOO_MANY_STREAMS");

      // Other users are unaffected
      const otherStream = await openStream(other);
      await otherStream.close();

      // Closing one frees a slot for this user
      const closed = streams.pop();
      await closed?.close();
      await until(() => !closed?.isOpen());

      const replacement = await openStream(person);
      streams.push(replacement);
    } finally {
      await Promise.all(streams.map((s) => s.close()));
    }
  });
});
