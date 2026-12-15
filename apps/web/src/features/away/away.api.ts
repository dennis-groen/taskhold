import { api, parseResponse, pathParam, type InferResponseType } from "@/lib/api.ts";

const away = api.away;

/** One time away: its first and last day, both included, and who's on it (user ids) */
export type Trip = InferResponseType<typeof away.$get, 200>["trips"][number];
export type TripInput = Omit<Trip, "id">;

export async function fetchTrips(): Promise<Trip[]> {
  return (await parseResponse(away.$get())).trips;
}

export async function createTrip(trip: Trip): Promise<Trip> {
  return (await parseResponse(away.$post({ json: trip }))).trip;
}

export async function updateTrip(tripId: string, changes: Partial<TripInput>): Promise<Trip> {
  return (
    await parseResponse(
      away[":tripId"].$patch({ param: { tripId: pathParam(tripId) }, json: changes }),
    )
  ).trip;
}

/** Comes home early: `today`, the date on this device, is the first day home */
export async function endTrip(tripId: string, today: string): Promise<Trip | null> {
  return (
    await parseResponse(
      away[":tripId"].end.$post({ param: { tripId: pathParam(tripId) }, json: { today } }),
    )
  ).trip;
}

/**
 * Comes home early alone, off a trip others are still on: the days so far become a trip of the
 * person's own, `ownTripId`
 */
export async function comeHomeAlone(
  tripId: string,
  today: string,
  ownTripId: string,
): Promise<Trip | null> {
  return (
    await parseResponse(
      away[":tripId"].end.$post({
        param: { tripId: pathParam(tripId) },
        json: { today, ownTripId },
      }),
    )
  ).trip;
}

/** Takes back coming home alone: back on `tripId`, and `ownTripId` goes */
export async function rejoinTrip(tripId: string, ownTripId: string): Promise<Trip> {
  return (
    await parseResponse(
      away[":tripId"].rejoin.$post({ param: { tripId: pathParam(tripId) }, json: { ownTripId } }),
    )
  ).trip;
}

export async function deleteTrip(tripId: string): Promise<void> {
  await parseResponse(away[":tripId"].$delete({ param: { tripId: pathParam(tripId) } }));
}
