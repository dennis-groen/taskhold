import { api, parseResponse, pathParam, type InferResponseType } from "@/lib/api.ts";

const lists = api.shopping.lists;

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

/** Items the household keeps in another aisle than their name suggests */
export async function fetchAisles(): Promise<AisleChoice[]> {
  return (await parseResponse(api.shopping.aisles.$get())).choices;
}

/** Keeps items with this name (as itemKey has it) in `aisle` on every list; null undoes that */
export async function setAisle(name: string, aisle: Aisle | null): Promise<void> {
  await parseResponse(api.shopping.aisles.$put({ json: { name, aisle } }));
}

/** What the household bought in the last year, one entry per name, for "buy again" */
export async function fetchHistory(): Promise<BoughtItem[]> {
  return (await parseResponse(api.shopping.history.$get())).items;
}

/** Removes past buys by name so they stop showing up in "buy again" */
export async function forgetHistory(names: string[]): Promise<number> {
  return (await parseResponse(api.shopping.history.forget.$post({ json: { names } }))).removed;
}

export async function fetchLists(): Promise<ShoppingListSummary[]> {
  return (await parseResponse(lists.$get())).lists;
}

export async function fetchList(listId: string): Promise<ShoppingList> {
  return (await parseResponse(lists[":listId"].$get({ param: { listId: pathParam(listId) } })))
    .list;
}

/** `id` is chosen by the app, so a create sent twice makes one list */
export async function createList(list: { id: string; name: string }): Promise<ShoppingList> {
  return (await parseResponse(lists.$post({ json: list }))).list;
}

export async function renameList(listId: string, name: string): Promise<void> {
  await parseResponse(
    lists[":listId"].$patch({ param: { listId: pathParam(listId) }, json: { name } }),
  );
}

/** The list's aisles in its shop's order; null for the usual order */
export async function setAisleOrder(listId: string, order: Aisle[] | null): Promise<void> {
  await parseResponse(
    lists[":listId"]["aisle-order"].$put({ param: { listId: pathParam(listId) }, json: { order } }),
  );
}

/** Sorts the list into aisles or not; null leaves it to its items (plain-lists.ts) */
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

/** `photoId` puts back the photo of an item added again by Undo, if the household still keeps it */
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

/**
 * Tells the household the person is going shopping. `id` is chosen by the app, so a start sent
 * twice makes one trip. Returns the trip now running, which is someone else's when they were first.
 */
export async function startTrip(listId: string, id: string): Promise<ShoppingTrip> {
  return (
    await parseResponse(
      lists[":listId"].trip.$post({ param: { listId: pathParam(listId) }, json: { id } }),
    )
  ).trip;
}

/** Ends the list's trip. Nobody is notified. */
export async function endTrip(listId: string): Promise<void> {
  await parseResponse(lists[":listId"].trip.$delete({ param: { listId: pathParam(listId) } }));
}

/** Removes the checked items among `itemIds` from the list, or every checked item without them */
export async function clearCheckedItems(listId: string, itemIds?: string[]): Promise<number> {
  return (
    await parseResponse(
      lists[":listId"]["clear-checked"].$post({
        param: { listId: pathParam(listId) },
        json: { itemIds },
      }),
    )
  ).removed;
}

/**
 * Stores the photo and puts it on the item, in place of any it had. `photoId` is chosen by the app,
 * so an upload sent twice stores one photo.
 */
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
        // The body is the photo itself; init's headers take the place of the client's
        { init: { body: photo, headers: { "content-type": photo.type } } },
      ),
    )
  ).item;
}

/** A photo of the household's, as the API keeps it */
export async function fetchPhoto(photoId: string): Promise<Blob> {
  const response = await api.shopping.photos[":photoId"].$get({
    param: { photoId: pathParam(photoId) },
  });
  if (!response.ok) await parseResponse(response);
  return response.blob();
}
