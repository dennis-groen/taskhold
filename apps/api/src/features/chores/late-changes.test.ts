// Changes to a chore that arrive late: they waited offline while a housemate did or skipped it. Made-up
// sequences of them are in late-changes.properties.test.ts.
import { describe, expect, it } from "vitest";

import { app } from "../../app.ts";
import { householdWith, json, signUp, utcToday, type TestUser } from "../../../test/harness.ts";

type Sent = { entryId?: string; lastOn?: string | null };

function complete(person: TestUser, choreId: string, today = utcToday(), sent: Sent = {}) {
  return person.api.chores[":choreId"].complete.$post({
    param: { choreId },
    json: { today: today.toString(), ...sent },
  });
}

function skip(person: TestUser, choreId: string, today = utcToday(), sent: Sent = {}) {
  return person.api.chores[":choreId"].skip.$post({
    param: { choreId },
    json: { today: today.toString(), ...sent },
  });
}

describe("a change that waited offline while a housemate did the chore", () => {
  const today = utcToday();
  const daysAgo = (days: number) => today.subtract({ days });

  /** Sam's chore, due two days ago, in a household with Noor */
  async function shared() {
    const sam = await signUp("Sam");
    const noor = await signUp("Noor");
    await householdWith(sam, noor);
    const due = daysAgo(2).toString();
    const created = await sam.api.chores.$post({
      json: { name: "Bins", repeat: { every: 1, unit: "week" }, dueOn: due, assigneeId: null },
    });
    const { id } = (await json(created, 201)).chore;
    const chore = sam.api.chores[":choreId"];
    const param = { choreId: id };
    return {
      sam,
      noor,
      id,
      due,
      read: async () => (await json(await chore.$get({ param }), 200)).chore,
      undo: async (entryId?: string) =>
        (await json(await chore.undo.$post({ param, json: { entryId } }), 200)).chore,
      move: async (move: { dueOn: string; ifDueOn?: string; ifLastOn?: string | null }) =>
        (await json(await chore.$patch({ param, json: move }), 200)).chore,
    };
  }

  it("leaves the later completion's due date and history alone", async () => {
    const { sam, noor, id } = await shared();
    const { chore: done } = await json(await complete(noor, id), 200);

    expect((await json(await complete(sam, id, daysAgo(2)), 200)).chore).toEqual(done);
    expect((await json(await skip(sam, id, daysAgo(1)), 200)).chore).toEqual(done);
  });

  it("only takes back the entry Undo names, never the housemate's", async () => {
    const { sam, noor, id, undo } = await shared();
    const [sams, noors] = [crypto.randomUUID(), crypto.randomUUID()];
    await json(await complete(sam, id, daysAgo(1), { entryId: sams }), 200);
    const { chore: done } = await json(await complete(noor, id, today, { entryId: noors }), 200);

    expect(await undo(sams)).toEqual(done);
    const undone = await undo(noors);
    expect(undone.history.map((entry) => entry.completedBy?.id)).toEqual([sam.id]);
  });

  it("changes nothing when Undo names an entry taken back already", async () => {
    const { sam, id, due, undo } = await shared();
    const entryId = crypto.randomUUID();
    await json(await complete(sam, id, today, { entryId }), 200);
    expect(await undo(entryId)).toMatchObject({ dueOn: due, history: [] });
    expect(await undo(entryId)).toMatchObject({ dueOn: due, history: [] });
  });

  it("takes back one of two ticks the same person made on one day, however often it's sent", async () => {
    const { sam, id, undo, move } = await shared();
    const [first, second] = [crypto.randomUUID(), crypto.randomUUID()];
    await json(await complete(sam, id, today, { entryId: first }), 200);
    // Set back to today, so it can be done again
    await move({ dueOn: today.toString() });
    await json(await complete(sam, id, today, { entryId: second }), 200);

    await undo(second);
    expect((await undo(second)).history.map((entry) => entry.id)).toEqual([first]);
  });

  it("keeps a due date someone picked since when Undo arrives", async () => {
    const { sam, id, undo, move } = await shared();
    const entryId = crypto.randomUUID();
    await json(await complete(sam, id, today, { entryId }), 200);
    const picked = today.add({ days: 3 }).toString();
    await move({ dueOn: picked });
    expect(await undo(entryId)).toMatchObject({ dueOn: picked, history: [] });
  });

  it("doesn't skip the time after the one a housemate did the same day", async () => {
    const { sam, noor, id } = await shared();
    const { chore: done } = await json(await complete(noor, id), 200);
    expect((await json(await skip(sam, id, today, { lastOn: null }), 200)).chore).toEqual(done);
  });

  it("counts a tick for the time a housemate skipped the same day", async () => {
    const { sam, noor, id } = await shared();
    // On fixed days, a tick for the next time would move it on once more
    const days = [today.dayOfWeek];
    const param = { choreId: id };
    const repeat = { kind: "fixed" as const, unit: "week" as const, every: 1, days };
    const dueOn = today.toString();
    await json(await sam.api.chores[":choreId"].$patch({ param, json: { repeat, dueOn } }), 200);
    const { chore: skipped } = await json(await skip(noor, id), 200);
    const { chore: done } = await json(await complete(sam, id, today, { lastOn: null }), 200);
    expect(done.dueOn).toBe(skipped.dueOn);
    expect(done.lastCompletion).toMatchObject({ skipped: false, completedBy: { id: sam.id } });
  });

  it("refuses a move that only says what it saw, or only half of it", async () => {
    const { sam, id, due } = await shared();
    const param = { choreId: id };
    const dueOn = today.toString();
    for (const body of [{ ifDueOn: due }, { ifLastOn: null }, { dueOn, ifLastOn: null }]) {
      expect((await sam.api.chores[":choreId"].$patch({ param, json: body })).status).toBe(400);
    }
  });

  it("doesn't put it off, or take that back", async () => {
    const { noor, id, due, move } = await shared();
    const putOff = { dueOn: daysAgo(1).toString(), ifDueOn: due, ifLastOn: null };
    const { chore: done } = await json(await complete(noor, id), 200);

    expect(await move(putOff)).toEqual(done);
    // Its Undo, even when the housemate's tick led to the very date it was put off to
    const back = { dueOn: due, ifDueOn: done.dueOn ?? "", ifLastOn: null };
    expect(await move(back)).toEqual(done);
  });

  it("puts it off, and back, while nobody has touched it", async () => {
    const { due, move } = await shared();
    const tomorrow = today.add({ days: 1 }).toString();
    const moved = await move({ dueOn: tomorrow, ifDueOn: due, ifLastOn: null });
    expect(moved.dueOn).toBe(tomorrow);
    const back = await move({ dueOn: due, ifDueOn: tomorrow, ifLastOn: null });
    expect(back.dueOn).toBe(due);
  });

  it("takes back the newest entry for an app from before Undo named one, which sends no body", async () => {
    const { sam, id, due, read } = await shared();
    await json(await complete(sam, id), 200);
    const response = await app.request(`/api/chores/${id}/undo`, {
      method: "POST",
      headers: { cookie: sam.cookie, origin: "http://localhost:5173" },
    });
    expect(response.status).toBe(200);
    expect(await read()).toMatchObject({ dueOn: due, history: [] });
  });
});
