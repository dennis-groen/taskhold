import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { db } from "../../db/db.ts";
import { choreCompletion } from "./chores.table.ts";
import { householdWith, json, signUp, utcToday, type TestUser } from "../../../test/harness.ts";

async function choreOf(person: TestUser, name = "Vacuum") {
  const repeat = { every: 1, unit: "week" } as const;
  const dueOn = utcToday().toString();
  const created = await person.api.chores.$post({
    json: { name, repeat, dueOn, assigneeId: null },
  });
  return (await json(created, 201)).chore;
}

function tapOn(choreId: string) {
  return { param: { choreId }, json: { today: utcToday().toString() } };
}

async function daysOf(choreId: string) {
  return (await db.select().from(choreCompletion).where(eq(choreCompletion.choreId, choreId)))
    .map((entry) => entry.completedOn.toString())
    .toSorted()
    .toReversed();
}

describe("a chore's history", () => {
  it("shows the ten newest completions, the first being the last completion", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const chore = await choreOf(owner);
    const days = Array.from({ length: 12 }, (_, ago) => utcToday().subtract({ days: ago }));
    await db.insert(choreCompletion).values(
      days.map((day) => ({
        choreId: chore.id,
        completedById: owner.id,
        completedOn: day,
        createdAt: day.toZonedDateTime("UTC").toInstant(),
      })),
    );

    const response = await owner.api.chores[":choreId"].$get({ param: { choreId: chore.id } });
    const { chore: shown } = await json(response, 200);
    expect(shown.history.map((entry) => entry.completedOn)).toEqual(
      days.slice(0, 10).map((day) => day.toString()),
    );
    expect(shown.lastCompletion).toEqual(shown.history[0]);
  });

  it("keeps the hundred newest entries of a chore, done or skipped, and leaves other chores alone", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const [vacuum, windows] = [await choreOf(owner), await choreOf(owner, "Windows")];
    const days = Array.from({ length: 101 }, (_, ago) => utcToday().subtract({ days: ago + 7 }));
    for (const chore of [vacuum, windows]) {
      await db.insert(choreCompletion).values(
        days.map((day) => ({
          choreId: chore.id,
          completedById: owner.id,
          completedOn: day,
          createdAt: day.toZonedDateTime("UTC").toInstant(),
        })),
      );
    }
    const kept = (newest: Temporal.PlainDate[]) =>
      [...newest, ...days].slice(0, 100).map((day) => day.toString());

    await json(await owner.api.chores[":choreId"].complete.$post(tapOn(vacuum.id)), 200);
    expect(await daysOf(vacuum.id)).toEqual(kept([utcToday()]));
    expect(await daysOf(windows.id)).toHaveLength(101);

    await json(await owner.api.chores[":choreId"].skip.$post(tapOn(windows.id)), 200);
    expect(await daysOf(windows.id)).toEqual(kept([utcToday()]));
  });
});
