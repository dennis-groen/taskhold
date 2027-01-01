import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { app } from "../../app.ts";
import { db } from "../../db/db.ts";
import * as awayService from "../away/away.service.ts";
import * as choresService from "../chores/chores.service.ts";
import * as todosService from "../todos/todos.service.ts";
import { startEvent } from "../../lib/wide-event.ts";
import * as remindersRepo from "./reminders.repo.ts";
import * as remindersService from "./reminders.service.ts";
import type { PushMessage, PushResult, PushTarget } from "../../lib/push.ts";
import {
  errorCode,
  householdWith,
  json,
  signUp,
  utcToday,
  type TestUser,
} from "../../../test/harness.ts";

async function turnOn(person: TestUser, timeZone = "UTC") {
  const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
  const response = await person.api.reminders.subscription.$put({
    json: {
      subscription: { endpoint, keys: { p256dh: "BPublicKey-x_1", auth: "secret_1" } },
      timeZone,
    },
  });
  await json(response, 200);
  return endpoint;
}

function recorder(result: PushResult = "sent") {
  const sent: { endpoint: string; message: PushMessage }[] = [];
  const send = async (target: PushTarget, message: PushMessage) => {
    sent.push({ endpoint: target.endpoint, message });
    return result;
  };
  return { sent, send, to: (endpoint: string) => sent.filter((s) => s.endpoint === endpoint) };
}

function todayAt(time: string): Temporal.Instant {
  return utcToday().toZonedDateTime({ timeZone: "UTC", plainTime: time }).toInstant();
}

async function choreOf(
  person: TestUser,
  chore: { name: string; dueOn: Temporal.PlainDate | null; assigneeId?: string | null },
) {
  const response = await person.api.chores.$post({
    json: {
      name: chore.name,
      repeat: null,
      dueOn: chore.dueOn?.toString() ?? null,
      assigneeId: chore.assigneeId ?? null,
    },
  });
  return (await json(response, 201)).chore;
}

async function todoOf(person: TestUser, name: string, dueOn?: Temporal.PlainDate) {
  const response = await person.api.todos.$post({
    json: { name, ...(dueOn && { dueOn: dueOn.toString() }) },
  });
  return (await json(response, 201)).todo;
}

function queriesFor(people: TestUser[]) {
  return startEvent("test", async (event) => {
    const due = people.map(({ id }) => ({ userId: id, today: utcToday(), day: utcToday() }));
    await choresService.findChoresToRemind(people.map(({ id }) => id));
    await todosService.findDueTodos(due);
    await awayService.findAway(due);
    return event.db.queries;
  });
}

describe("turning reminders on", () => {
  it("only accepts devices of real push services", async () => {
    const person = await signUp();
    for (const endpoint of [
      "https://evil.example/push",
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://fcm.googleapis.com:8443/fcm/send/abc",
      "https://fcm.googleapis.com.evil.example/x",
      "https://localhost/fcm",
      "https://attacker.example%2e.push.apple.com/x",
      "https://127.0.0.1%2E.push.apple.com/x",
      "https://evil.example;.notify.windows.com/",
      "https://evil.example`.notify.windows.com/",
      "https://evil.example{.push.services.mozilla.com/",
      "https://fcm.googleapis.com\\@evil.example/",
      "https://user:pass@fcm.googleapis.com/fcm/send/abc",
    ]) {
      const response = await person.api.reminders.subscription.$put({
        json: { subscription: { endpoint, keys: { p256dh: "abc", auth: "def" } }, timeZone: "UTC" },
      });
      expect(await errorCode(response, 400)).toBe("INVALID_REQUEST");
    }
  });

  it("starts at 08:00 in the device's time zone, and the time can be changed", async () => {
    const person = await signUp();
    expect((await json(await person.api.reminders.$get(), 200)).settings).toBeNull();
    await turnOn(person, "Europe/Amsterdam");

    const status = await json(await person.api.reminders.$get(), 200);
    expect(status).toMatchObject({
      available: true,
      settings: { remindAt: "08:00", timeZone: "Europe/Amsterdam" },
    });
    expect(status.publicKey).toBeTruthy();

    const changed = await person.api.reminders.settings.$patch({ json: { remindAt: "19:30" } });
    expect((await json(changed, 200)).settings?.remindAt).toBe("19:30");
    const invalid = await person.api.reminders.settings.$patch({ json: { remindAt: "25:00" } });
    expect(await errorCode(invalid, 400)).toBe("INVALID_REQUEST");
  });

  it("can't change the time before turning them on", async () => {
    const person = await signUp();
    const response = await person.api.reminders.settings.$patch({ json: { remindAt: "09:00" } });
    expect(await errorCode(response, 409)).toBe("REMINDERS_OFF");
  });
});

describe("the daily summary", () => {
  it("goes to each of the person's devices, once a day", async () => {
    const person = await signUp();
    await householdWith(person);
    await choreOf(person, { name: "Bins", dueOn: utcToday(), assigneeId: person.id });
    const phone = await turnOn(person);
    const laptop = await turnOn(person);

    const push = recorder();
    await remindersService.sendDueReminders(todayAt("09:00"), { send: push.send });

    const summary = { title: "1 chore today", body: "Bins", url: "/chores", tag: "chore-reminder" };
    expect(push.to(phone).map((s) => s.message)).toEqual([summary]);
    expect(push.to(laptop).map((s) => s.message)).toEqual([summary]);

    const again = recorder();
    await remindersService.sendDueReminders(todayAt("15:00"), { send: again.send });
    expect(again.sent).toEqual([]);
  });

  it("waits for the person's own time in their own time zone", async () => {
    const person = await signUp();
    await householdWith(person);
    await choreOf(person, { name: "Bins", dueOn: utcToday() });
    const phone = await turnOn(person, "Asia/Tokyo");
    await json(await person.api.reminders.settings.$patch({ json: { remindAt: "20:00" } }), 200);

    const early = recorder();
    await remindersService.sendDueReminders(todayAt("10:30"), { send: early.send });
    expect(early.to(phone)).toEqual([]);

    const onTime = recorder();
    await remindersService.sendDueReminders(todayAt("11:00"), { send: onTime.send });
    expect(onTime.to(phone).map((s) => s.message.title)).toEqual(["1 chore today"]);
  });

  it("carries on with the next person when sending to one fails", async () => {
    const unlucky = await signUp();
    const lucky = await signUp();
    await householdWith(unlucky);
    await householdWith(lucky);
    await choreOf(unlucky, { name: "Bins", dueOn: utcToday() });
    await choreOf(lucky, { name: "Plants", dueOn: utcToday() });
    const unluckyPhone = await turnOn(unlucky);
    const luckyPhone = await turnOn(lucky);

    const push = recorder();
    const send = async (target: PushTarget, message: PushMessage) => {
      if (target.endpoint === unluckyPhone) throw new Error("The push library blew up");
      return push.send(target, message);
    };
    const result = await remindersService.sendDueReminders(todayAt("09:00"), { send });

    expect(result.failed).toBeGreaterThanOrEqual(1);
    expect(push.to(luckyPhone)).toHaveLength(1);
  });

  it("tries again ten minutes later when no device could be reached, and then only sends once", async () => {
    const ann = await signUp();
    await householdWith(ann);
    await choreOf(ann, { name: "Bins", dueOn: utcToday() });
    const phone = await turnOn(ann);

    const sentAt = async (time: string, result: PushResult) => {
      const push = recorder(result);
      await remindersService.sendDueReminders(todayAt(time), {
        send: push.send,
        clock: () => todayAt(time),
      });
      return push.to(phone).length;
    };

    expect(await sentAt("09:00", "failed")).toBe(1);
    expect(await sentAt("09:09", "sent")).toBe(0);
    expect(await sentAt("09:10", "failed")).toBe(1);
    expect(await sentAt("09:19", "sent")).toBe(0);
    expect(await sentAt("09:20", "sent")).toBe(1);
    expect(await sentAt("09:30", "sent")).toBe(0);
  });

  it("doesn't try again when one phone got it, or when the push service turned it down", async () => {
    const [ann, ben] = [await signUp(), await signUp()];
    await householdWith(ann, ben);
    await choreOf(ann, { name: "Bins", dueOn: utcToday() });
    const [reached, unreachable] = [await turnOn(ann), await turnOn(ann)];
    const refused = await turnOn(ben);

    const send = async ({ endpoint }: PushTarget): Promise<PushResult> => {
      if (endpoint === unreachable) return "failed";
      return endpoint === refused ? "refused" : "sent";
    };
    await remindersService.sendDueReminders(todayAt("09:00"), { send });

    const later = recorder();
    await remindersService.sendDueReminders(todayAt("12:00"), { send: later.send });
    expect([reached, unreachable, refused].flatMap(later.to)).toEqual([]);
  });

  it("tries again once when two servers do so at the same moment", async () => {
    const ann = await signUp();
    await householdWith(ann);
    await choreOf(ann, { name: "Bins", dueOn: utcToday() });
    const phone = await turnOn(ann);
    const nine = todayAt("09:00");
    await remindersService.sendDueReminders(nine, {
      send: recorder("failed").send,
      clock: () => nine,
    });

    const tenPast = todayAt("09:10");
    const push = recorder();
    await Promise.all([
      remindersService.sendDueReminders(tenPast, { send: push.send, clock: () => tenPast }),
      remindersService.sendDueReminders(tenPast, { send: push.send, clock: () => tenPast }),
    ]);
    expect(push.to(phone)).toHaveLength(1);
  });

  it("sends to several people at once, so one slow push service doesn't hold up the rest", async () => {
    const [ann, ben] = [await signUp(), await signUp()];
    await householdWith(ann, ben);
    await choreOf(ann, { name: "Bins", dueOn: utcToday() });
    const phones = [await turnOn(ann), await turnOn(ben)];
    const tried = new Set<string>();

    const send = async ({ endpoint }: PushTarget): Promise<PushResult> => {
      if (!phones.includes(endpoint)) return "sent";
      tried.add(endpoint);
      await expect.poll(() => tried.size).toBe(phones.length);
      return "sent";
    };
    await remindersService.sendDueReminders(todayAt("09:00"), { send });

    expect([...tried].toSorted()).toEqual(phones.toSorted());
  });

  it("tries people it couldn't reach last, and starts no more of them after half a minute", async () => {
    const people = [];
    for (let count = 0; count < 21; count++) people.push(await signUp());
    const newcomer = await signUp();
    const phones: string[] = [];
    for (const person of people) {
      await householdWith(person);
      await choreOf(person, { name: "Bins", dueOn: utcToday() });
      phones.push(await turnOn(person));
    }

    const runAt = async (time: string) => {
      let clock = todayAt(time);
      const tried: string[] = [];
      const hang = async ({ endpoint }: PushTarget): Promise<PushResult> => {
        if (!phones.includes(endpoint)) return "sent";
        tried.push(endpoint);
        await Promise.resolve();
        clock = clock.add({ seconds: 30 });
        return "failed";
      };
      await remindersService.sendDueReminders(todayAt(time), { send: hang, clock: () => clock });
      return tried;
    };
    expect(await runAt("09:00")).toHaveLength(21);

    await householdWith(newcomer);
    await choreOf(newcomer, { name: "Bins", dueOn: utcToday() });
    const late = await turnOn(newcomer);
    phones.push(late);
    const [first, ...retried] = await runAt("10:00");
    expect(first).toBe(late);
    expect(retried.length).toBeGreaterThan(1);
    expect(retried.length).toBeLessThan(21);
    expect(new Set(retried).size).toBe(retried.length);
  });

  it("sends everyone in a run their own household's chores and their own to-dos", async () => {
    const [ann, ben, cas] = [await signUp(), await signUp(), await signUp()];
    await householdWith(ann, ben);
    await householdWith(cas);
    const today = utcToday();
    await choreOf(ann, { name: "Bins", dueOn: today });
    await choreOf(ann, { name: "Plants", dueOn: today, assigneeId: ben.id });
    await choreOf(cas, { name: "Windows", dueOn: today });
    await todoOf(ann, "Call the dentist", today);
    await todoOf(ann, "Tomorrow's errand", today.add({ days: 1 }));
    await todoOf(cas, "Tomorrow's errand", today.add({ days: 1 }));
    const phones = [await turnOn(ann), await turnOn(ben), await turnOn(cas, "Pacific/Kiritimati")];

    const push = recorder();
    await remindersService.sendDueReminders(todayAt("20:00"), { send: push.send });

    expect(phones.map((phone) => push.to(phone).map((s) => s.message.body))).toEqual([
      ["Bins and Call the dentist"],
      ["Bins and Plants"],
      ["Windows and Tomorrow's errand"],
    ]);
  });

  it("reads what a run needs in as many queries for three households as for one", async () => {
    const people = [await signUp(), await signUp(), await signUp()];
    for (const person of people) {
      await householdWith(person);
      await choreOf(person, { name: "Bins", dueOn: utcToday() });
      const day = utcToday().toString();
      const trip = { firstDay: day, lastDay: day, memberIds: [person.id] };
      await json(await person.api.away.$post({ json: trip }), 201);
    }

    expect(await queriesFor(people)).toBe(await queriesFor(people.slice(0, 1)));
  });

  it("a person who turns the daily reminder off gets no summary", async () => {
    const person = await signUp();
    await householdWith(person);
    await choreOf(person, { name: "Bins", dueOn: utcToday() });
    const phone = await turnOn(person);

    const off = await person.api.reminders.settings.$patch({ json: { dailySummary: false } });
    expect((await json(off, 200)).settings?.dailySummary).toBe(false);

    const push = recorder();
    await remindersService.sendDueReminders(todayAt("09:00"), { send: push.send });
    expect(push.to(phone)).toEqual([]);
  });
});

describe("while away", () => {
  it("sends an away member nothing, and the chores nobody's assigned to go to whoever's home", async () => {
    const away = await signUp();
    const home = await signUp();
    await householdWith(away, home);
    const today = utcToday();
    await choreOf(away, { name: "Bins", dueOn: today });
    await choreOf(away, { name: "Plants", dueOn: today, assigneeId: away.id });
    await todoOf(away, "Call the dentist", today);
    const trip = await away.api.away.$post({
      json: {
        firstDay: today.toString(),
        lastDay: today.add({ days: 3 }).toString(),
        memberIds: [away.id],
      },
    });
    await json(trip, 201);
    const awayPhone = await turnOn(away);
    const homePhone = await turnOn(home);

    const push = recorder();
    await remindersService.sendDueReminders(todayAt("09:00"), { send: push.send });

    expect(push.to(awayPhone)).toEqual([]);
    expect(push.to(homePhone).map((s) => s.message.body)).toEqual(["Bins"]);
  });

  it("reads a chore held by time away as due on the first day home", async () => {
    const person = await signUp();
    await householdWith(person);
    const today = utcToday();
    await choreOf(person, { name: "Plants", dueOn: today, assigneeId: person.id });
    const trip = { firstDay: today.toString(), lastDay: today.toString(), memberIds: [person.id] };
    await json(await person.api.away.$post({ json: trip }), 201);
    const phone = await turnOn(person, "Pacific/Kiritimati");

    const push = recorder();
    await remindersService.sendDueReminders(todayAt("20:00"), { send: push.send });

    expect(push.to(phone).map((s) => s.message.title)).toEqual(["1 chore today"]);
  });
});

describe("devices", () => {
  it("are forgotten when the push service says they're gone", async () => {
    const person = await signUp();
    await turnOn(person);
    const gone = recorder("gone");
    expect(await remindersService.sendTest(person.id, gone.send)).toBe(0);
    expect(gone.sent).toHaveLength(1);

    await expect(remindersService.sendTest(person.id, recorder().send)).rejects.toMatchObject({
      code: "NO_REMINDER_DEVICES",
    });
  });

  it("saved before the endpoint check was strict are never sent to, and are forgotten", async () => {
    const person = await signUp();
    const keep = await turnOn(person);
    await remindersRepo.upsertSubscription(
      {
        userId: person.id,
        endpoint: `https://evil.example;.push.apple.com/${randomUUID()}`,
        p256dh: "BPublicKey-x_1",
        auth: "secret_1",
      },
      db,
    );

    const push = recorder();
    expect(await remindersService.sendTest(person.id, push.send)).toBe(1);
    expect(push.sent.map((s) => s.endpoint)).toEqual([keep]);
    const left = await remindersRepo.findSubscriptions(person.id, db);
    expect(left.map((device) => device.endpoint)).toEqual([keep]);
  });

  it("move to whoever signs in on that browser, and turn off one at a time", async () => {
    const first = await signUp();
    const second = await signUp();
    const browser = await turnOn(first);
    const keep = await turnOn(first);

    await json(
      await second.api.reminders.subscription.$put({
        json: {
          subscription: { endpoint: browser, keys: { p256dh: "BPublicKey-x_1", auth: "secret_1" } },
          timeZone: "UTC",
        },
      }),
      200,
    );
    const firstDevices = await remindersRepo.findSubscriptions(first.id, db);
    expect(firstDevices.map((device) => device.endpoint)).toEqual([keep]);

    const off = await first.api.reminders.subscription.$delete({ json: { endpoint: browser } });
    expect(off.status).toBe(204);
    const secondPush = recorder();
    await remindersService.sendTest(second.id, secondPush.send);
    expect(secondPush.sent.map((s) => s.endpoint)).toEqual([browser]);
  });

  it("stop on the other devices when the person signs out of those, and only theirs", async () => {
    const person = await signUp();
    const housemate = await signUp();
    const here = await turnOn(person);
    await turnOn(person);
    const theirs = await turnOn(housemate);

    const ended = await person.api.viewer["other-sessions"].$delete({ json: { endpoint: here } });
    expect(ended.status).toBe(200);

    const push = recorder();
    await remindersService.sendTest(person.id, push.send);
    expect(push.sent.map((s) => s.endpoint)).toEqual([here]);
    expect(await remindersRepo.findSubscriptions(housemate.id, db)).toEqual([
      expect.objectContaining({ endpoint: theirs }),
    ]);
  });

  it("stop everywhere when an app from before devices were named signs out of the others", async () => {
    const person = await signUp();
    await turnOn(person);

    const response = await app.request("/api/viewer/other-sessions", {
      method: "DELETE",
      headers: { cookie: person.cookie, origin: "http://localhost:5173" },
    });

    expect(response.status).toBe(200);
    expect(await remindersRepo.findSubscriptions(person.id, db)).toEqual([]);
  });

  it("stay with their owner when someone else submits the endpoint without its secret", async () => {
    const owner = await signUp();
    const other = await signUp();
    const phone = await turnOn(owner);

    const taken = await other.api.reminders.subscription.$put({
      json: {
        subscription: { endpoint: phone, keys: { p256dh: "BOther", auth: "other" } },
        timeZone: "UTC",
      },
    });
    expect(await errorCode(taken, 409)).toBe("PUSH_DEVICE_TAKEN");

    const push = recorder();
    expect(await remindersService.sendTest(owner.id, push.send)).toBe(1);
    expect(await remindersRepo.findSubscriptions(other.id, db)).toEqual([]);
  });

  it("are kept to the 10 most recently turned on, per person", async () => {
    const person = await signUp();
    const oldest = await turnOn(person);
    const second = await turnOn(person);
    for (let device = 0; device < 8; device++) await turnOn(person);
    await json(
      await person.api.reminders.subscription.$put({
        json: {
          subscription: { endpoint: oldest, keys: { p256dh: "BPublicKey-x_1", auth: "secret_1" } },
          timeZone: "UTC",
        },
      }),
      200,
    );
    const newest = await turnOn(person);

    const endpoints = (await remindersRepo.findSubscriptions(person.id, db)).map((d) => d.endpoint);
    expect(endpoints).toHaveLength(10);
    expect(endpoints).toEqual(expect.arrayContaining([oldest, newest]));
    expect(endpoints).not.toContain(second);
  });
});

describe("test notifications", () => {
  it("go out at most once a minute per person, even when asked for all at once", async () => {
    const person = await signUp();
    await turnOn(person);

    const push = recorder();
    const burst = await Promise.allSettled(
      Array.from({ length: 5 }, () => remindersService.sendTest(person.id, push.send)),
    );
    expect(burst.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(push.sent).toHaveLength(1);

    const again = await person.api.reminders.test.$post();
    expect(await errorCode(again, 429)).toBe("TEST_SENT_RECENTLY");

    const other = await signUp();
    await turnOn(other);
    expect(await remindersService.sendTest(other.id, recorder().send)).toBe(1);
  });
});
