import { api, parseResponse, pathParam, type InferResponseType } from "../../lib/api.ts";

const houseInfo: (typeof api)["house-info"] = api["house-info"];

export type HouseInfo = InferResponseType<typeof houseInfo.$get, 200>;
export type Entry = HouseInfo["entries"][number];

export type EntryContent = Entry extends infer Each
  ? Each extends Entry
    ? Pick<Each, "kind" | "fields" | "sensitive">
    : never
  : never;
export type EntryKind = Entry["kind"];

export async function fetchHouseInfo(): Promise<HouseInfo> {
  return parseResponse(houseInfo.$get());
}

export async function createEntry(input: EntryContent & { id: string }): Promise<Entry> {
  const json = input as Parameters<typeof houseInfo.$post>[0]["json"];
  return (await parseResponse(houseInfo.$post({ json }))).entry;
}

export async function updateEntry(entryId: string, content: EntryContent): Promise<Entry> {
  const json = content as Parameters<(typeof houseInfo)[":entryId"]["$put"]>[0]["json"];
  return (
    await parseResponse(
      houseInfo[":entryId"].$put({ param: { entryId: pathParam(entryId) }, json }),
    )
  ).entry;
}

export async function deleteEntry(entryId: string): Promise<void> {
  await parseResponse(houseInfo[":entryId"].$delete({ param: { entryId: pathParam(entryId) } }));
}

export async function acknowledgeDeparture(leftAt: string): Promise<void> {
  await parseResponse(houseInfo.departure.acknowledge.$post({ json: { leftAt } }));
}
