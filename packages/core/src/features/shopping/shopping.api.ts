import {
  api,
  isUnreachable,
  parseResponse,
  pathParam,
  type InferResponseType,
} from "../../lib/api.ts";

const lists: typeof api.shopping.lists = api.shopping.lists;

export type ShoppingListSummary = InferResponseType<typeof lists.$get, 200>["lists"][number];
export type ShoppingList = InferResponseType<(typeof lists)[":listId"]["$get"], 200>["list"];
export type ShoppingItem = ShoppingList["items"][number];
export type ShoppingTrip = NonNullable<ShoppingList["trip"]>;
export type BoughtItem = InferResponseType<typeof api.shopping.history.$get, 200>["items"][number];
export type AisleChoice = InferResponseType<
  typeof api.shopping.aisles.$get,
  200
>["choices"][number];
type Aisle = AisleChoice["aisle"];

export async function fetchAisles(): Promise<AisleChoice[]> {
  return (await parseResponse(api.shopping.aisles.$get())).choices;
}

export async function setAisle(name: string, aisle: Aisle | null): Promise<void> {
  await parseResponse(api.shopping.aisles.$put({ json: { name, aisle } }));
}

export async function fetchHistory(): Promise<BoughtItem[]> {
  return (await parseResponse(api.shopping.history.$get())).items;
}

export async function forgetHistory(names: string[]): Promise<number> {
  return (await parseResponse(api.shopping.history.forget.$post({ json: { names } }))).removed;
}

export async function fetchLists(): Promise<ShoppingListSummary[]> {
  return (await parseResponse(lists.$get())).lists;
}

type ListBatch = { ids: Set<string>; answer: Promise<Map<string, ShoppingList>> };

let gathering: ListBatch | null = null;

export async function fetchList(listId: string): Promise<ShoppingList> {
  gathering ??= gatherLists();
  gathering.ids.add(listId);
  return (await gathering.answer).get(listId) ?? fetchOneList(listId);
}

function gatherLists(): ListBatch {
  const ids = new Set<string>();
  const answer = Promise.resolve().then(() => {
    gathering = null;
    return fetchTogether([...ids]);
  });
  return { ids, answer };
}

async function fetchTogether(ids: string[]): Promise<Map<string, ShoppingList>> {
  if (ids.length === 1) return new Map();
  try {
    const together = api.shopping["lists-with-items"].$get({ query: { ids: ids.join(",") } });
    return new Map((await parseResponse(together)).lists.map((list) => [list.id, list]));
  } catch (error) {
    if (isUnreachable(error)) throw error;
    return new Map();
  }
}

async function fetchOneList(listId: string): Promise<ShoppingList> {
  return (await parseResponse(lists[":listId"].$get({ param: { listId: pathParam(listId) } })))
    .list;
}

export async function createList(list: { id: string; name: string }): Promise<ShoppingList> {
  return (await parseResponse(lists.$post({ json: list }))).list;
}

export async function renameList(listId: string, name: string): Promise<void> {
  await parseResponse(
    lists[":listId"].$patch({ param: { listId: pathParam(listId) }, json: { name } }),
  );
}

export async function setAisleOrder(listId: string, order: Aisle[] | null): Promise<void> {
  await parseResponse(
    lists[":listId"]["aisle-order"].$put({ param: { listId: pathParam(listId) }, json: { order } }),
  );
}

export async function setSortByAisle(listId: string, sortByAisle: boolean | null): Promise<void> {
  await parseResponse(
    lists[":listId"]["sort-by-aisle"].$put({
      param: { listId: pathParam(listId) },
      json: { sortByAisle },
    }),
  );
}

export async function deleteList(listId: string): Promise<void> {
  await parseResponse(lists[":listId"].$delete({ param: { listId: pathParam(listId) } }));
}

export async function addItem(
  listId: string,
  item: { id: string; name: string; quantity: string | null; photoId?: string },
): Promise<ShoppingItem> {
  return (
    await parseResponse(
      lists[":listId"].items.$post({ param: { listId: pathParam(listId) }, json: item }),
    )
  ).item;
}

export async function updateItem(
  listId: string,
  itemId: string,
  changes: { name?: string; quantity?: string | null; checked?: boolean; photoId?: string | null },
): Promise<ShoppingItem> {
  return (
    await parseResponse(
      lists[":listId"].items[":itemId"].$patch({
        param: { listId: pathParam(listId), itemId: pathParam(itemId) },
        json: changes,
      }),
    )
  ).item;
}

export async function deleteItem(listId: string, itemId: string): Promise<void> {
  await parseResponse(
    lists[":listId"].items[":itemId"].$delete({
      param: { listId: pathParam(listId), itemId: pathParam(itemId) },
    }),
  );
}

export async function startTrip(listId: string, id: string): Promise<ShoppingTrip> {
  return (
    await parseResponse(
      lists[":listId"].trip.$post({ param: { listId: pathParam(listId) }, json: { id } }),
    )
  ).trip;
}

export async function endTrip(listId: string): Promise<void> {
  await parseResponse(lists[":listId"].trip.$delete({ param: { listId: pathParam(listId) } }));
}

export async function clearCheckedItems(listId: string, joinedAt?: string): Promise<number> {
  return (
    await parseResponse(
      lists[":listId"]["clear-checked"].$post({
        param: { listId: pathParam(listId) },
        json: { joinedAt },
      }),
    )
  ).removed;
}

export async function uploadItemPhoto(
  ref: { listId: string; itemId: string; photoId: string },
  photo: Blob,
): Promise<ShoppingItem> {
  const param = {
    listId: pathParam(ref.listId),
    itemId: pathParam(ref.itemId),
    photoId: pathParam(ref.photoId),
  };
  return (
    await parseResponse(
      lists[":listId"].items[":itemId"].photo[":photoId"].$put(
        { param },
        { init: { body: photo, headers: { "content-type": photo.type } } },
      ),
    )
  ).item;
}

export async function fetchPhoto(photoId: string): Promise<Blob> {
  const response = await api.shopping.photos[":photoId"].$get({
    param: { photoId: pathParam(photoId) },
  });
  if (!response.ok) await parseResponse(response);
  return response.blob();
}
