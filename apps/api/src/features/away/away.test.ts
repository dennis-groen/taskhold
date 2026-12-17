import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  errorCode,
  householdWith,
  json,
  signUp,
  utcToday,
  type TestUser,
} from "../../../test/harness.ts";

const inDays = (days: number) => utcToday().add({ days }).toString();

async function tripOf(
  person: TestUser,
  trip: { memberIds?: string[]; firstDay?: string; lastDay?: string; id?: string } = {},
) {
  const created = await person.api.away.$post({
    json: {
      ...(trip.id && { id: trip.id }),
      firstDay: trip.firstDay ?? inDays(5),
      lastDay: trip.lastDay ?? inDays(19),
      memberIds: trip.memberIds ?? [person.id],
    },
  });
  return (await json(created, 201)).trip;
}

async function tripsOf(person: TestUser) {
  return (await json(await person.api.away.$get(), 200)).trips;
}

async function couple() {
  const me = await signUp("Me");
  const partner = await signUp("Partner");
  await householdWith(me, partner);
  return { me, partner };
}

describe("setting a trip", () => {
  it("covers everyone going, and every member sees it", async () => {
    const { me, partner } = await couple();
    const trip = await tripOf(me, { memberIds: [me.id, partner.id] });

    expect(trip).toMatchObject({ firstDay: inDays(5), lastDay: inDays(19) });
    expect(trip.memberIds.toSorted()).toEqual([me.id, partner.id].toSorted());
    expect(await tripsOf(partner)).toEqual([trip]);
  });

  it("makes one trip when the same add is sent twice", async () => {
    const { me } = await couple();
    const id = randomUUID();
    await tripOf(me, { id });
    await tripOf(me, { id });
    expect(await tripsOf(me)).toHaveLength(1);
  });

  it("can't start before today", async () => {
    const { me } = await couple();
    const attempt = await me.api.away.$post({
      json: { firstDay: inDays(-3), lastDay: inDays(4), memberIds: [me.id] },
    });
    expect(await errorCode(attempt, 400)).toBe("AWAY_STARTS_IN_THE_PAST");
  });

  it("can't end before it starts", async () => {
    const { me } = await couple();
    const attempt = await me.api.away.$post({
      json: { firstDay: inDays(5), lastDay: inDays(4), memberIds: [me.id] },
    });
    expect(attempt.status).toBe(400);
  });

  it("only takes members of the household, the person setting it among them", async () => {
    const { me, partner } = await couple();
    const stranger = await signUp("Stranger");
    const withStranger = await me.api.away.$post({
      json: { firstDay: inDays(1), lastDay: inDays(2), memberIds: [me.id, stranger.id] },
    });
    expect(await errorCode(withStranger, 400)).toBe("AWAY_MEMBER_NOT_IN_HOUSEHOLD");

    const withoutMe = await me.api.away.$post({
      json: { firstDay: inDays(1), lastDay: inDays(2), memberIds: [partner.id] },
    });
    expect(await errorCode(withoutMe, 400)).toBe("AWAY_WITHOUT_YOU");
  });

  it("can't put a member on two trips at once", async () => {
    const { me, partner } = await couple();
    await tripOf(partner, { firstDay: inDays(10), lastDay: inDays(12) });
    const attempt = await me.api.away.$post({
      json: { firstDay: inDays(5), lastDay: inDays(10), memberIds: [me.id, partner.id] },
    });
    expect(await errorCode(attempt, 409)).toBe("AWAY_OVERLAPS");

    // The day after the other trip ends is fine
    await tripOf(me, { firstDay: inDays(13), lastDay: inDays(15), memberIds: [me.id, partner.id] });
  });
});

describe("housemates at the same moment", () => {
  it("both put the same person away on the same days: one trip gets in", async () => {
    const { me, partner } = await couple();
    for (let start = 1; start <= 5; start++) {
      const days = { firstDay: inDays(start * 10), lastDay: inDays(start * 10 + 2) };
      const responses = await Promise.all([
        me.api.away.$post({ json: { ...days, memberIds: [me.id, partner.id] } }),
        partner.api.away.$post({ json: { ...days, memberIds: [partner.id] } }),
      ]);
      expect(responses.map((response) => response.status).toSorted((a, b) => a - b)).toEqual([
        201, 409,
      ]);
    }
    expect(await tripsOf(me)).toHaveLength(5);
  });
});

describe("how many trips a household keeps", () => {
  it("stops at 50, though a trip sent again at the ceiling still answers", async () => {
    const { me } = await couple();
    const ids = Array.from({ length: 50 }, () => randomUUID());
    for (const [index, id] of ids.entries()) {
      await tripOf(me, { id, firstDay: inDays(index * 2 + 1), lastDay: inDays(index * 2 + 1) });
    }
    const over = await me.api.away.$post({
      json: { firstDay: inDays(200), lastDay: inDays(200), memberIds: [me.id] },
    });
    expect(await errorCode(over, 409)).toBe("AWAY_LIMIT_REACHED");
    await tripOf(me, { id: ids[0], firstDay: inDays(1), lastDay: inDays(1) });
  });

  it("stops coming home alone at 50 too, as it makes a trip of its own", async () => {
    const { me, partner } = await couple();
    const shared = await tripOf(me, {
      firstDay: inDays(-1),
      lastDay: inDays(1),
      memberIds: [me.id, partner.id],
    });
    for (let index = 1; index < 50; index++) {
      await tripOf(me, { firstDay: inDays(index * 2 + 1), lastDay: inDays(index * 2 + 1) });
    }
    const ended = await me.api.away[":tripId"].end.$post({
      param: { tripId: shared.id },
      json: { today: inDays(1), ownTripId: randomUUID() },
    });
    expect(await errorCode(ended, 409)).toBe("AWAY_LIMIT_REACHED");
    expect((await tripsOf(me)).find((trip) => trip.id === shared.id)?.memberIds).toHaveLength(2);
  });
});

describe("changing a trip", () => {
  it("moves its dates and who's going, for anyone on it", async () => {
    const { me, partner } = await couple();
    const trip = await tripOf(me, { memberIds: [me.id, partner.id] });
    const moved = await partner.api.away[":tripId"].$patch({
      param: { tripId: trip.id },
      json: { lastDay: inDays(21), memberIds: [partner.id] },
    });
    expect((await json(moved, 200)).trip).toMatchObject({
      firstDay: inDays(5),
      lastDay: inDays(21),
      memberIds: [partner.id],
    });
  });

  it("can't be changed by a member who isn't on it", async () => {
    const { me, partner } = await couple();
    const trip = await tripOf(me);
    const attempt = await partner.api.away[":tripId"].$patch({
      param: { tripId: trip.id },
      json: { lastDay: inDays(30) },
    });
    expect(await errorCode(attempt, 403)).toBe("NOT_ON_THIS_TRIP");
  });

  it("checks overlaps against the other trips only", async () => {
    const { me } = await couple();
    const trip = await tripOf(me);
    const later = await me.api.away[":tripId"].$patch({
      param: { tripId: trip.id },
      json: { firstDay: inDays(6) },
    });
    await json(later, 200);

    await tripOf(me, { firstDay: inDays(25), lastDay: inDays(26) });
    const onto = await me.api.away[":tripId"].$patch({
      param: { tripId: trip.id },
      json: { lastDay: inDays(25) },
    });
    expect(await errorCode(onto, 409)).toBe("AWAY_OVERLAPS");
  });
});

describe("a trip under way", () => {
  it("keeps its first day and who's on it: only the days still to come change", async () => {
    const { me, partner } = await couple();
    const trip = await tripOf(me, {
      firstDay: inDays(-1),
      lastDay: inDays(10),
      memberIds: [me.id, partner.id],
    });
    const param = { tripId: trip.id };
    const moved = await me.api.away[":tripId"].$patch({ param, json: { firstDay: inDays(2) } });
    expect(await errorCode(moved, 400)).toBe("AWAY_ALREADY_STARTED");
    const without = await me.api.away[":tripId"].$patch({ param, json: { memberIds: [me.id] } });
    expect(await errorCode(without, 400)).toBe("AWAY_ALREADY_STARTED");
    const longer = await me.api.away[":tripId"].$patch({ param, json: { lastDay: inDays(12) } });
    expect((await json(longer, 200)).trip).toMatchObject({ lastDay: inDays(12) });
  });
});

describe("ending a trip early", () => {
  it("makes today the first day home of a trip under way", async () => {
    const { me } = await couple();
    const trip = await tripOf(me, { firstDay: inDays(-1), lastDay: inDays(10) });
    const ended = await me.api.away[":tripId"].end.$post({
      param: { tripId: trip.id },
      json: { today: inDays(1) },
    });
    expect((await json(ended, 200)).trip).toMatchObject({ lastDay: inDays(0) });
    expect(await tripsOf(me)).toMatchObject([{ lastDay: inDays(0) }]);
  });

  it("drops a trip that hasn't started", async () => {
    const { me } = await couple();
    const trip = await tripOf(me);
    const ended = await me.api.away[":tripId"].end.$post({
      param: { tripId: trip.id },
      json: { today: inDays(0) },
    });
    expect((await json(ended, 200)).trip).toBeNull();
    expect(await tripsOf(me)).toEqual([]);
  });

  it("deletes a planned trip, and deleting one that's gone does nothing", async () => {
    const { me } = await couple();
    const trip = await tripOf(me);
    const param = { tripId: trip.id };
    expect((await me.api.away[":tripId"].$delete({ param })).status).toBe(204);
    expect((await me.api.away[":tripId"].$delete({ param })).status).toBe(204);
    expect(await tripsOf(me)).toEqual([]);
  });
});

describe("coming home alone", () => {
  it("ends it for the asker only: their days so far become their own trip", async () => {
    const { me, partner } = await couple();
    const trip = await tripOf(me, {
      firstDay: inDays(-1),
      lastDay: inDays(10),
      memberIds: [me.id, partner.id],
    });
    const ownTripId = randomUUID();
    const send = () =>
      me.api.away[":tripId"].end.$post({
        param: { tripId: trip.id },
        json: { today: inDays(1), ownTripId },
      });
    const ended = await send();
    expect((await json(ended, 200)).trip).toMatchObject({
      id: ownTripId,
      firstDay: inDays(-1),
      lastDay: inDays(0),
      memberIds: [me.id],
    });
    // Sent twice, as an offline change can be, it gives the same answer
    expect((await json(await send(), 200)).trip).toMatchObject({ id: ownTripId });
    expect(await tripsOf(partner)).toMatchObject([
      { id: trip.id, lastDay: inDays(10), memberIds: [partner.id] },
      { id: ownTripId, lastDay: inDays(0), memberIds: [me.id] },
    ]);
  });

  it("can be taken back: the asker is on the trip again", async () => {
    const { me, partner } = await couple();
    const trip = await tripOf(me, {
      firstDay: inDays(-1),
      lastDay: inDays(10),
      memberIds: [me.id, partner.id],
    });
    const ownTripId = randomUUID();
    await me.api.away[":tripId"].end.$post({
      param: { tripId: trip.id },
      json: { today: inDays(1), ownTripId },
    });
    const rejoin = () =>
      me.api.away[":tripId"].rejoin.$post({ param: { tripId: trip.id }, json: { ownTripId } });
    expect((await json(await rejoin(), 200)).trip.memberIds.toSorted()).toEqual(
      [me.id, partner.id].toSorted(),
    );
    expect(await tripsOf(me)).toHaveLength(1);
    // Twice does the same as once
    expect((await rejoin()).status).toBe(200);
  });

  it("can't put someone back on a trip they didn't leave", async () => {
    const { me, partner } = await couple();
    const trip = await tripOf(partner, { firstDay: inDays(-1), lastDay: inDays(10) });
    const mine = await tripOf(me, { firstDay: inDays(12), lastDay: inDays(14) });
    const attempt = await me.api.away[":tripId"].rejoin.$post({
      param: { tripId: trip.id },
      json: { ownTripId: mine.id },
    });
    expect(await errorCode(attempt, 403)).toBe("NOT_ON_THIS_TRIP");
  });
});

describe("another household's trips", () => {
  it("look like trips that don't exist", async () => {
    const { me } = await couple();
    const outsider = await signUp("Outsider");
    await householdWith(outsider);
    const trip = await tripOf(me);
    const param = { tripId: trip.id };

    expect(await tripsOf(outsider)).toEqual([]);
    const changed = await outsider.api.away[":tripId"].$patch({
      param,
      json: { lastDay: inDays(30) },
    });
    expect(await errorCode(changed, 404)).toBe("TRIP_NOT_FOUND");
    const ended = await outsider.api.away[":tripId"].end.$post({
      param,
      json: { today: inDays(0) },
    });
    expect(await errorCode(ended, 404)).toBe("TRIP_NOT_FOUND");
    const endedAlone = await outsider.api.away[":tripId"].end.$post({
      param,
      json: { today: inDays(0), ownTripId: randomUUID() },
    });
    expect(await errorCode(endedAlone, 404)).toBe("TRIP_NOT_FOUND");
    const rejoined = await outsider.api.away[":tripId"].rejoin.$post({
      param,
      json: { ownTripId: randomUUID() },
    });
    expect(await errorCode(rejoined, 404)).toBe("TRIP_NOT_FOUND");
    expect((await outsider.api.away[":tripId"].$delete({ param })).status).toBe(204);
    expect(await tripsOf(me)).toHaveLength(1);
  });

  it("can't be taken over by reusing a trip's id", async () => {
    const { me } = await couple();
    const outsider = await signUp("Outsider");
    await householdWith(outsider);
    const trip = await tripOf(me);
    const attempt = await outsider.api.away.$post({
      json: { id: trip.id, firstDay: inDays(1), lastDay: inDays(2), memberIds: [outsider.id] },
    });
    expect(await errorCode(attempt, 409)).toBe("TRIP_ID_TAKEN");
  });
});

describe("leaving the household", () => {
  it("takes the member off their trips, and a trip with nobody left goes", async () => {
    const { me, partner } = await couple();
    const shared = await tripOf(me, { memberIds: [me.id, partner.id] });
    await tripOf(partner, { firstDay: inDays(30), lastDay: inDays(31) });

    await json(await partner.api.households.current.leave.$post(), 200);

    expect(await tripsOf(me)).toEqual([{ ...shared, memberIds: [me.id] }]);
  });
});
