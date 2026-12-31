import { api, parseResponse, pathParam, type InferResponseType } from "../../lib/api.ts";

const away: typeof api.away = api.away;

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

export async function endTrip(tripId: string, today: string): Promise<Trip | null> {
  return (
    await parseResponse(
      away[":tripId"].end.$post({ param: { tripId: pathParam(tripId) }, json: { today } }),
    )
  ).trip;
}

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
