// What leaving a trip, or clearing its list's ticked items, does: the rule both apps use
import { describe, expect, it } from "vitest";

import { tripLeaving, type TripLeaving } from "./trip-leaving.ts";

const joinedAt = "2026-11-01T12:00:00.123456Z";
const stay = { joinedAt };

type Case = [string, Parameters<typeof tripLeaving>[0], TripLeaving];

const cases: Case[] = [
  ["not on the trip", { stay: null, others: 1, clearing: true, stillToGet: 0 }, "not-on-trip"],
  [
    "a request meant for an earlier stay",
    { stay, meant: "2026-11-01T11:00:00Z", others: 0, clearing: true, stillToGet: 0 },
    "not-on-trip",
  ],
  [
    "a request whose stay has nanosecond digits that round to this stay",
    { stay, meant: "2026-11-01T12:00:00.123456400Z", others: 0, clearing: true, stillToGet: 0 },
    "finished",
  ],
  [
    "a request for the stay held as an Instant",
    {
      stay: { joinedAt: Temporal.Instant.from(joinedAt) },
      meant: joinedAt,
      others: 1,
      clearing: true,
      stillToGet: 2,
    },
    "left",
  ],
  [
    "no stay sent (an older app, or End trip) is judged on the stay",
    { stay, others: 0, clearing: false, stillToGet: 3 },
    "ended",
  ],
  [
    "clearing with nothing left to get, alone",
    { stay, meant: joinedAt, others: 0, clearing: true, stillToGet: 0 },
    "finished",
  ],
  [
    "clearing with nothing left to get, with others out",
    { stay, meant: joinedAt, others: 2, clearing: true, stillToGet: 0 },
    "finished",
  ],
  [
    "clearing with things to get and others out",
    { stay, meant: joinedAt, others: 1, clearing: true, stillToGet: 2 },
    "left",
  ],
  [
    "the last one clearing partway",
    { stay, meant: joinedAt, others: 0, clearing: true, stillToGet: 2 },
    "ended",
  ],
  ["the last one ending the trip", { stay, others: 0, clearing: false, stillToGet: 0 }, "ended"],
  [
    "ending (not clearing) with everything ticked and others out",
    { stay, others: 1, clearing: false, stillToGet: 0 },
    "left",
  ],
];

describe("tripLeaving", () => {
  it.each(cases)("%s", (_, input, outcome) => {
    expect(tripLeaving(input)).toBe(outcome);
  });
});
