import { api, parseResponse, type InferResponseType } from "../../lib/api.ts";

export type HousemateAction = InferResponseType<typeof api.demo.housemate.$post, 200>;

export async function startDemo(): Promise<void> {
  await parseResponse(api.demo.$post());
}

export async function endDemo(): Promise<void> {
  await parseResponse(api.demo.$delete());
}

export async function askHousemate(): Promise<HousemateAction> {
  return parseResponse(api.demo.housemate.$post({ query: {} }));
}
