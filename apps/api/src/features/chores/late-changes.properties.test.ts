// Two devices on one chore, or one to-do, in sequences fast-check makes up: one follows along online,
// the other makes changes without a connection that arrive later. They go through the API and its
// database, sent as the web app sends them: with the day they were made and what they were made
// against. The examples are in late-changes.test.ts and todos.test.ts. Try more sequences with
// FC_RUNS=20000 pnpm test late-changes.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { propertyRuns } from "../../../test/schedule-arbitraries.ts";
import { householdWith, json, signUp, utcToday } from "../../../test/harness.ts";

type Day = Temporal.PlainDate;
type Shown = { dueOn: string | null; lastOn: string | null };
type Rule =
  | { kind: "rolling"; unit: "day" | "week"; every: number }
  | { kind: "fixed"; unit: "week"; every: number; days: number[] };

/** One chore or to-do, and what a device can send about it. Everything but `read` answers nothing. */
type Thing = {
  /** All the API says about it, to compare */
  read: () => Promise<Shown & { all: unknown }>;
  tick: (device: Device, on: Day, seen: Shown) => Promise<unknown>;
  skip: (device: Device, on: Day, seen: Shown) => Promise<unknown>;
  /** Takes back what the device sent last */
  undo: (device: Device, on: Day, skipped: boolean) => Promise<unknown>;
  /** Moves the date from what the device saw */
  move: (device: Device, dueOn: string, seen: Shown) => Promise<unknown>;
  /** A date picked in the form, which always counts */
  setDate: (dueOn: string) => Promise<unknown>;
};
type Device = "online" | "offline";

const today = utcToday();
const ago = (days: number) => today.subtract({ days });

async function choreMaker() {
  const people = { online: await signUp("Noor"), offline: await signUp("Sam") };
  await householdWith(people.online, people.offline);
  const { online } = people;
  return async (repeat: Rule, dueOn: string): Promise<Thing & { remove: () => unknown }> => {
    const created = await online.api.chores.$post({
      json: { name: "Bins", repeat, dueOn, assigneeId: null },
    });
    const param = { choreId: (await json(created, 201)).chore.id };
    const { online: noor, offline: sam } = people;
    const as = (device: Device) => (device === "online" ? noor : sam).api.chores[":choreId"];
    let entryId = "";
    const move = (on: Day, { lastOn }: Shown) => {
      entryId = crypto.randomUUID();
      return { param, json: { today: on.toString(), entryId, lastOn } };
    };
    return {
      read: async () => {
        const { chore } = await json(await as("online").$get({ param }), 200);
        return {
          dueOn: chore.dueOn,
          lastOn: chore.lastCompletion?.completedOn ?? null,
          all: chore,
        };
      },
      tick: async (device, on, seen) => json(await as(device).complete.$post(move(on, seen)), 200),
      skip: async (device, on, seen) => json(await as(device).skip.$post(move(on, seen)), 200),
      undo: async (device) => json(await as(device).undo.$post({ param, json: { entryId } }), 200),
      move: async (device, to, seen) => {
        const was = { ifDueOn: seen.dueOn ?? undefined, ifLastOn: seen.lastOn };
        return json(await as(device).$patch({ param, json: { dueOn: to, ...was } }), 200);
      },
      setDate: async (to) => json(await as("online").$patch({ param, json: { dueOn: to } }), 200),
      remove: () => as("online").$delete({ param }),
    };
  };
}

async function todoMaker() {
  // One person's two devices
  const { api } = await signUp();
  const todo = api.todos[":todoId"];
  return async (repeat: Rule, dueOn: string): Promise<Thing & { remove: () => unknown }> => {
    const id = crypto.randomUUID();
    await json(await api.todos.$post({ json: { id, name: "Rent", repeat, dueOn } }), 201);
    const param = { todoId: id };
    return {
      read: async () => {
        const { todos } = await json(await api.todos.$get(), 200);
        const now = todos.find((one) => one.id === id);
        if (!now) throw new Error("The to-do is gone");
        return { dueOn: now.dueOn, lastOn: now.lastMove?.on ?? now.lastDoneOn, all: now };
      },
      tick: async (_device, on) =>
        json(await todo.complete.$post({ param, json: { today: on.toString() } }), 200),
      skip: async (_device, on) =>
        json(await todo.skip.$post({ param, json: { today: on.toString() } }), 200),
      // 409 when there's nothing to take back, which changes nothing either
      undo: (_device, on, skipped) =>
        todo.undo.$post({ param, json: { on: on.toString(), skipped } }),
      move: async (_device, to, seen) =>
        json(
          await todo.$patch({ param, json: { dueOn: to, ifDueOn: seen.dueOn ?? undefined } }),
          200,
        ),
      setDate: async (to) => json(await todo.$patch({ param, json: { dueOn: to } }), 200),
      remove: () => todo.$delete({ param }),
    };
  };
}

const actions = fc.constantFrom("tick", "skip", "putOff", "setDate");
/** What has an Undo in the app: a date picked in the form has none */
const undoable = fc.constantFrom("tick", "skip", "putOff");
/** Something done, maybe with its Undo tapped straight after */
const steps = fc.record({
  action: actions,
  undone: fc.boolean(),
  daysLater: fc.integer({ min: 0, max: 2 }),
  setTo: fc.integer({ min: -4, max: 4 }),
});
type Step = { action: "tick" | "skip" | "putOff" | "setDate"; undone: boolean; setTo: number };

const things = fc
  .record({
    due: fc.integer({ min: -9, max: 3 }).map((days) => today.add({ days })),
    kind: fc.constantFrom("rolling" as const, "fixed" as const),
    unit: fc.constantFrom("day" as const, "week" as const),
    every: fc.integer({ min: 1, max: 3 }),
    otherDay: fc.integer({ min: 1, max: 7 }),
  })
  .map(({ due, kind, unit, every, otherDay }) => ({
    dueOn: due.toString(),
    repeat:
      kind === "rolling"
        ? { kind, unit, every }
        : // It has to be due on one of its days
          {
            kind,
            unit: "week" as const,
            every,
            days: [...new Set([due.dayOfWeek, otherDay])],
          },
  }));

/** Sends a step as the web app would, by a device that shows `seen` on the day `on` */
async function send(thing: Thing, device: Device, step: Step, on: Day, seen: Shown) {
  const { action, undone } = step;
  if (action === "setDate") {
    if (device === "online") await thing.setDate(on.add({ days: step.setTo }).toString());
    return;
  }
  if (action === "putOff") {
    if (!seen.dueOn || Temporal.PlainDate.compare(seen.dueOn, on) > 0) return;
    const tomorrow = on.add({ days: 1 }).toString();
    await thing.move(device, tomorrow, seen);
    if (undone) await thing.move(device, seen.dueOn, { ...seen, dueOn: tomorrow });
    return;
  }
  // Ticked or skipped that day already as far as it knows, so the app offers neither
  if (seen.lastOn === on.toString()) return;
  await thing[action](device, on, seen);
  if (undone) await thing.undo(device, on, action === "skip");
}

/** Plays steps online from `from`, a day at most `until`. Returns the day it got to. */
async function playOnline(
  thing: Thing,
  played: readonly (Step & { daysLater: number })[],
  from: Day,
  until: Day,
) {
  let on = from;
  for (const step of played) {
    const next = on.add({ days: step.daysLater });
    on = Temporal.PlainDate.compare(next, until) > 0 ? until : next;
    await send(thing, "online", step, on, await thing.read());
  }
  return on;
}

// Each sequence is some twenty requests, so far fewer than the pure rules' properties try
const numRuns = Math.ceil(propertyRuns / 20);
const some = fc.array(steps, { maxLength: 3 });
const waiting = fc.array(steps, { minLength: 1, maxLength: 2 });

// Side by side, as each property mostly waits on the database and makes its own people and things.
// One after another, this file alone set how long the API's tests took.
describe.concurrent.each([
  ["chore", choreMaker],
  ["to-do", todoMaker],
])("a %s two devices change", (kind, maker) => {
  it("isn't changed by what waited offline while the other device did or skipped it later", async () => {
    const make = await maker();
    await fc.assert(
      fc.asyncProperty(
        fc.record({ of: things, before: some, waiting, meanwhile: some, last: steps }),
        async ({ of, before, waiting: queue, meanwhile, last }) => {
          const thing = await make(of.repeat, of.dueOn);
          await playOnline(thing, before, ago(6), ago(4));
          const seen = await thing.read();
          await playOnline(thing, meanwhile, ago(3), ago(1));
          // It ends with a tick or skip that stands, on a later day than anything that waited
          await thing[last.action === "skip" ? "skip" : "tick"](
            "online",
            today,
            await thing.read(),
          );
          const now = await thing.read();

          for (const step of queue) await send(thing, "offline", step, ago(3), seen);
          expect(await thing.read()).toEqual(now);
          await thing.remove();
        },
      ),
      { numRuns },
    );
  }, 60_000);

  it("can always be ticked off on a day it's due", async () => {
    const make = await maker();
    await fc.assert(
      fc.asyncProperty(
        fc.record({ of: things, before: some, waiting, meanwhile: some }),
        async ({ of, before, waiting: queue, meanwhile }) => {
          const thing = await make(of.repeat, of.dueOn);
          await playOnline(thing, before, ago(6), ago(3));
          const seen = await thing.read();
          await playOnline(thing, meanwhile, ago(3), today);
          for (const step of queue) await send(thing, "offline", step, ago(3), seen);

          const { dueOn } = await thing.read();
          if (dueOn && Temporal.PlainDate.compare(dueOn, today) <= 0) {
            await thing.tick("online", today, await thing.read());
            const next = (await thing.read()).dueOn;
            expect(next && Temporal.PlainDate.compare(next, today)).toBe(1);
          }
          await thing.remove();
        },
      ),
      { numRuns },
    );
  }, 60_000);

  it("is as it was after a tick, skip or put-off and its Undo", async () => {
    const make = await maker();
    await fc.assert(
      fc.asyncProperty(things, some, undoable, async (of, before, action) => {
        const thing = await make(of.repeat, of.dueOn);
        await playOnline(thing, before, ago(6), ago(1));
        const was = await thing.read();
        await send(thing, "online", { action, undone: true, setTo: 0 }, today, was);
        const { dueOn } = await thing.read();
        expect(dueOn).toBe(was.dueOn);
        await thing.remove();
      }),
      { numRuns },
    );
  }, 60_000);

  if (kind === "chore") {
    const late = fc.record({ action: fc.constantFrom("tick", "skip"), undone: fc.boolean() });
    it("keeps a housemate's tick when a tick or skip from the same day, and its Undo, arrive after it", async () => {
      const make = await maker();
      await fc.assert(
        fc.asyncProperty(things, some, late, async (of, before, step) => {
          const thing = await make(of.repeat, of.dueOn);
          await playOnline(thing, before, ago(6), ago(1));
          const seen = await thing.read();
          await thing.tick("online", today, seen);
          const now = await thing.read();
          await send(thing, "offline", { ...step, setTo: 0 }, today, seen);
          expect(await thing.read()).toEqual(now);
          await thing.remove();
        }),
        { numRuns },
      );
    }, 60_000);
  }
});
