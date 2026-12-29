// Settling time away (chores.scheduler.ts): once a trip is over everywhere, the dates it held are
// written into the chores and the trip goes, with nothing on screen changing.
import { randomUUID } from "node:crypto";

import { eq, inArray } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { householdWith, json, signUp, utcToday, type TestUser } from "../../../test/harness.ts";
import { db } from "../../db/db.ts";
import { awayMember, awayTrip } from "../away/away.table.ts";
import { householdMember } from "../households/households.table.ts";
import { settleEndedTrips } from "./chores.service.ts";
import { chore as choreTable, choreCompletion } from "./chores.table.ts";

const inDays = (days: number) => utcToday().add({ days });

async function choreOf(person: TestUser, chore: { dueOn: string; assigneeId: string | null }) {
  const created = await person.api.chores.$post({
    json: { name: "Vacuum", repeat: { every: 1, unit: "week" }, ...chore },
  });
  return (await json(created, 201)).chore;
}

async function choresOf(person: TestUser) {
  return (await json(await person.api.chores.$get(), 200)).chores;
}

/**
 * A trip set straight in the database, as if from days ago: the API won't take one starting in
 * the past. Days count from today.
 */
async function pastTrip(people: TestUser[], firstDay: number, lastDay: number): Promise<string> {
  const memberships = await db
    .select({ id: householdMember.id, householdId: householdMember.householdId })
    .from(householdMember)
    .where(
      inArray(
        householdMember.userId,
        people.map((person) => person.id),
      ),
    );
  const [first] = memberships;
  if (!first) throw new Error("No membership");
  const tripId = randomUUID();
  await db.insert(awayTrip).values({
    id: tripId,
    householdId: first.householdId,
    firstDay: inDays(firstDay),
    lastDay: inDays(lastDay),
  });
  await db.insert(awayMember).values(memberships.map(({ id }) => ({ tripId, memberId: id })));
  return tripId;
}

describe("settling time away that's over", () => {
  it("writes the dates a trip held into the chores once it's over everywhere, and forgets it", async () => {
    const owner = await signUp("Owner");
    await householdWith(owner);
    const held = await choreOf(owner, { dueOn: inDays(-5).toString(), assigneeId: owner.id });
    const tripId = await pastTrip([owner], -10, -3);
    expect(await choresOf(owner)).toMatchObject([{ id: held.id, dueOn: inDays(-2).toString() }]);

    await settleEndedTrips(utcToday());

    expect(await choresOf(owner)).toMatchObject([
      { id: held.id, dueOn: inDays(-2).toString(), held: false },
    ]);
    expect(await db.select().from(awayTrip).where(eq(awayTrip.id, tripId))).toEqual([]);
    const [stored] = await db.select().from(choreTable).where(eq(choreTable.id, held.id));
    expect(stored?.dueOn).toEqual(inDays(-2));
  });

  it("still lets Undo take back a tick whose next date a trip held", async () => {
    const owner = await signUp("Owner");
    await householdWith(owner);
    const { id } = await choreOf(owner, { dueOn: inDays(-6).toString(), assigneeId: owner.id });
    // Ticked before a trip that has held its next date since
    await db.insert(choreCompletion).values({
      choreId: id,
      completedById: owner.id,
      completedOn: inDays(-6),
      previousDueOn: inDays(-13),
      nextDueOn: inDays(-6),
    });
    await pastTrip([owner], -10, -3);
    await settleEndedTrips(utcToday());

    const undone = await owner.api.chores[":choreId"].undo.$post({
      param: { choreId: id },
      json: {},
    });
    expect((await json(undone, 200)).chore.dueOn).toBe(inDays(-13).toString());
  });

  it("keeps a date two trips held together once one of them is over", async () => {
    const owner = await signUp("Owner");
    const partner = await signUp("Partner");
    await householdWith(owner, partner);
    const anyones = await choreOf(owner, { dueOn: inDays(-5).toString(), assigneeId: null });
    await pastTrip([owner], -10, -3);
    await pastTrip([partner], -10, 5);
    // Both were away from 10 days ago until 3 days ago
    expect(await choresOf(owner)).toMatchObject([{ id: anyones.id, dueOn: inDays(-2).toString() }]);

    await settleEndedTrips(utcToday());

    expect(await choresOf(owner)).toMatchObject([{ id: anyones.id, dueOn: inDays(-2).toString() }]);
  });

  it("gives each chore a trip held its own date, and leaves the others alone", async () => {
    const owner = await signUp("Owner");
    const partner = await signUp("Partner");
    await householdWith(owner, partner);
    const early = await choreOf(owner, { dueOn: inDays(-9).toString(), assigneeId: owner.id });
    const late = await choreOf(owner, { dueOn: inDays(-5).toString(), assigneeId: partner.id });
    const theirs = await choreOf(owner, { dueOn: inDays(3).toString(), assigneeId: partner.id });
    await pastTrip([owner], -10, -7);
    await pastTrip([partner], -6, -3);

    await settleEndedTrips(utcToday());

    const stored = await db
      .select({ id: choreTable.id, dueOn: choreTable.dueOn })
      .from(choreTable)
      .where(inArray(choreTable.id, [early.id, late.id, theirs.id]));
    expect(new Map(stored.map(({ id, dueOn }) => [id, dueOn?.toString()]))).toEqual(
      new Map([
        [early.id, inDays(-6).toString()],
        [late.id, inDays(-2).toString()],
        [theirs.id, inDays(3).toString()],
      ]),
    );
  });
});
