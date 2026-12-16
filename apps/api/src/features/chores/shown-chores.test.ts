// Every route that sends a chore reads it through shown-chores.ts, held by time away
// (docs/adr/0007). One test per reader proves it's wired; the held rules themselves are tested in
// chore-schedule.test.ts.
import { describe, expect, it } from "vitest";

import { householdWith, json, signUp, utcToday, type TestUser } from "../../../test/harness.ts";
import type { CreateChoreInput } from "./chores.schema.ts";

const weekly = { every: 1, unit: "week" } as const;

async function choreOf(
  person: TestUser,
  chore: Partial<Pick<CreateChoreInput, "repeat">> & { dueOn: string; assigneeId?: string },
) {
  const created = await person.api.chores.$post({
    json: {
      name: "Vacuum",
      repeat: chore.repeat === undefined ? weekly : chore.repeat,
      dueOn: chore.dueOn,
      assigneeId: chore.assigneeId ?? null,
    },
  });
  return (await json(created, 201)).chore;
}

function complete(person: TestUser, choreId: string) {
  return person.api.chores[":choreId"].complete.$post({
    param: { choreId },
    json: { today: utcToday().toString() },
  });
}

function skip(person: TestUser, choreId: string) {
  return person.api.chores[":choreId"].skip.$post({
    param: { choreId },
    json: { today: utcToday().toString() },
  });
}

const inDays = (days: number) => utcToday().add({ days });

async function choresOf(person: TestUser) {
  return (await json(await person.api.chores.$get(), 200)).chores;
}

async function awayFor(person: TestUser, memberIds: string[], firstDay: number, lastDay: number) {
  const set = await person.api.away.$post({
    json: {
      firstDay: inDays(firstDay).toString(),
      lastDay: inDays(lastDay).toString(),
      memberIds,
    },
  });
  return (await json(set, 201)).trip;
}

describe("while members are away", () => {
  it("sends a held chore as due on the first day home, without changing its own date", async () => {
    const owner = await signUp("Owner");
    const partner = await signUp("Partner");
    await householdWith(owner, partner);
    const mine = await choreOf(owner, { dueOn: inDays(2).toString(), assigneeId: owner.id });
    const theirs = await choreOf(owner, { dueOn: inDays(2).toString(), assigneeId: partner.id });
    const trip = await awayFor(owner, [owner.id], 0, 5);

    expect(await choresOf(partner)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: mine.id, dueOn: inDays(6).toString(), held: true }),
        expect.objectContaining({ id: theirs.id, dueOn: inDays(2).toString(), held: false }),
      ]),
    );

    // Coming home today gives it back its own date
    const ended = await owner.api.away[":tripId"].end.$post({
      param: { tripId: trip.id },
      json: { today: inDays(0).toString() },
    });
    await json(ended, 200);
    expect(await choresOf(partner)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: mine.id, dueOn: inDays(2).toString(), held: false }),
      ]),
    );
  });

  it("holds a chore assigned to nobody only once everyone is away", async () => {
    const owner = await signUp("Owner");
    const partner = await signUp("Partner");
    await householdWith(owner, partner);
    const anyone = await choreOf(owner, { dueOn: inDays(2).toString() });
    await awayFor(owner, [owner.id], 0, 5);
    expect(await choresOf(owner)).toMatchObject([{ id: anyone.id, held: false }]);

    await awayFor(partner, [partner.id], 1, 3);
    expect(await choresOf(owner)).toMatchObject([
      { id: anyone.id, dueOn: inDays(4).toString(), held: true },
    ]);
  });

  it("skips a held chore from the day it comes due, the day the app shows", async () => {
    const owner = await signUp("Owner");
    const partner = await signUp("Partner");
    await householdWith(owner, partner);
    const held = await choreOf(owner, { dueOn: inDays(2).toString(), assigneeId: owner.id });
    await awayFor(owner, [owner.id], 0, 5);

    const skipped = await skip(partner, held.id);
    expect((await json(skipped, 200)).chore).toMatchObject({
      dueOn: inDays(13).toString(),
      held: false,
    });
  });

  it("sends a held chore's day home in its detail", async () => {
    const owner = await signUp("Owner");
    await householdWith(owner);
    const held = await choreOf(owner, { dueOn: inDays(2).toString(), assigneeId: owner.id });
    await awayFor(owner, [owner.id], 0, 5);

    const detail = await owner.api.chores[":choreId"].$get({ param: { choreId: held.id } });
    expect((await json(detail, 200)).chore).toMatchObject({
      dueOn: inDays(6).toString(),
      held: true,
      heldFrom: inDays(0).toString(),
    });
  });

  it("marks a held chore done from the day it comes due, the day the app shows", async () => {
    const owner = await signUp("Owner");
    const partner = await signUp("Partner");
    await householdWith(owner, partner);
    // Done early, a fixed chore counts for the day it's due: here the first fixed day home
    const held = await choreOf(owner, {
      repeat: { kind: "fixed", unit: "week", every: 1, days: [inDays(2).dayOfWeek] },
      dueOn: inDays(2).toString(),
      assigneeId: owner.id,
    });
    await awayFor(owner, [owner.id], 0, 5);
    expect(await choresOf(partner)).toMatchObject([{ dueOn: inDays(9).toString(), held: true }]);

    const done = await complete(partner, held.id);
    expect((await json(done, 200)).chore).toMatchObject({
      dueOn: inDays(16).toString(),
      held: false,
    });
  });

  it("clears a one-off chore that's done while its assignee is away", async () => {
    const owner = await signUp("Owner");
    const partner = await signUp("Partner");
    await householdWith(owner, partner);
    const held = await choreOf(owner, {
      repeat: null,
      dueOn: inDays(2).toString(),
      assigneeId: owner.id,
    });
    await awayFor(owner, [owner.id], 0, 5);
    await json(await complete(partner, held.id), 200);

    expect(await json(await partner.api.chores["clear-done"].$post(), 200)).toEqual({
      removed: 1,
    });
    expect(await choresOf(partner)).toEqual([]);
  });

  it("keeps its own date when an app from before time away renames it", async () => {
    const owner = await signUp("Owner");
    await householdWith(owner);
    const held = await choreOf(owner, { dueOn: inDays(2).toString(), assigneeId: owner.id });
    const trip = await awayFor(owner, [owner.id], 0, 5);
    // Such an app sends only what was changed, so the day home it shows isn't saved
    await json(
      await owner.api.chores[":choreId"].$patch({
        param: { choreId: held.id },
        json: { name: "Hoover" },
      }),
      200,
    );
    await owner.api.away[":tripId"].$delete({ param: { tripId: trip.id } });
    expect(await choresOf(owner)).toMatchObject([{ name: "Hoover", dueOn: inDays(2).toString() }]);
  });
});
