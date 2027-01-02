import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import { JotButton } from "@/components/JotButton.tsx";
import { choreChanges } from "@taskhold/core/features/chores/chores.changes.ts";
import type { ShoppingItem } from "@taskhold/core/features/shopping/shopping.api.ts";
import { shoppingChanges } from "@taskhold/core/features/shopping/shopping.changes.ts";
import {
  historyQuery,
  listQuery,
  listsQuery,
} from "@taskhold/core/features/shopping/shopping.queries.ts";
import { registerChanges } from "@taskhold/core/lib/offline-changes.ts";
import "@/styles/globals.css";

import { AddThingSheet, useAddingThing } from "./-AddThingSheet.tsx";

const api = vi.hoisted(() => ({
  addItem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  updateItem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  deleteItem: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  createChore: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
const never = vi.hoisted(() => () => new Promise(() => {}));
vi.mock("@taskhold/core/features/shopping/shopping.api.ts", async (original) => ({
  ...(await original<object>()),
  ...api,
  fetchHistory: never,
  fetchList: never,
  fetchLists: never,
}));
vi.mock("@taskhold/core/features/away/away.api.ts", async (original) => ({
  ...(await original<object>()),
  fetchTrips: never,
}));
vi.mock("@taskhold/core/features/chores/chores.api.ts", async (original) => ({
  ...(await original<object>()),
  createChore: api.createChore,
  fetchChores: never,
}));

const me = { id: "me", name: "Alex Lee", image: null };
const tomatoes: ShoppingItem = {
  id: "tomatoes",
  name: "Tomatoes",
  quantity: "6",
  checked: false,
  addedBy: me,
  checkedBy: null,
  checkedAt: null,
  createdAt: "2026-11-01T12:00:00Z",
  photoId: null,
};

function Adding() {
  const adding = useAddingThing("today");
  return (
    <>
      <JotButton label="Add something" unfinished={adding.unfinished} onClick={adding.start} />
      <AddThingSheet adding={adding} page="today" members={[me]} viewer={me} />
    </>
  );
}

async function openSheet() {
  const queryClient = new QueryClient();
  registerChanges(queryClient, shoppingChanges);
  registerChanges(queryClient, choreChanges);
  queryClient.setQueryData(historyQuery().queryKey, []);
  queryClient.setQueryData(listsQuery().queryKey, [
    { id: "list", name: "Groceries", itemCount: 1, openCount: 1 },
  ]);
  queryClient.setQueryData(listQuery("list").queryKey, {
    id: "list",
    name: "Groceries",
    items: [tomatoes],
    trip: null,
    aisleOrder: null,
    sortByAisle: null,
  });
  const router = createRouter({
    routeTree: createRootRoute({ component: Adding }),
    history: createMemoryHistory(),
  });
  await render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await page.getByRole("button", { name: "Add something" }).click();
  return page.getByRole("dialog");
}

beforeEach(() => {
  for (const send of Object.values(api)) send.mockReset().mockResolvedValue({});
});

describe("the add sheet", () => {
  it("adds items one after another from the keyboard, then closes with Done", async () => {
    const sheet = await openSheet();
    const field = sheet.getByRole("textbox", { name: "Item" });
    await expect.element(field).toHaveFocus();
    await userEvent.keyboard("2 milk{Enter}");
    await expect.element(sheet.getByRole("status")).toHaveTextContent("milk · 2 added.");
    await expect.element(field).toHaveFocus();
    await expect.element(field).toHaveValue("");
    await userEvent.keyboard("bread{Enter}");
    await expect.element(sheet.getByRole("status")).toHaveTextContent("bread added.");
    const done = sheet.getByRole("button", { name: "Done" });
    await vi.waitFor(() => {
      done.query()?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      expect(sheet.query()).toBeNull();
    });
    await expect.element(page.getByRole("button", { name: "Add something" })).toBeVisible();
    expect(api.addItem).toHaveBeenCalledTimes(2);
  });

  it("gives the words back with Undo", async () => {
    const sheet = await openSheet();
    await userEvent.keyboard("2 milk{Enter}");
    await sheet.getByRole("button", { name: "Undo" }).click();
    await expect.element(sheet.getByRole("textbox", { name: "Item" })).toHaveValue("2 milk");
  });

  it("keeps the words of a question you leave open", async () => {
    const sheet = await openSheet();
    await userEvent.keyboard("8 tomatoes{Enter}");
    await expect.element(sheet.getByRole("button", { name: "Make it 8" })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await page.getByRole("button", { name: "8 tomatoes Not added yet" }).click();
    await expect.element(sheet.getByRole("textbox", { name: "Item" })).toHaveValue("8 tomatoes");
  });

  it("asks about an item that's on the list, and gives the focus back to the field", async () => {
    const sheet = await openSheet();
    await userEvent.keyboard("tomatoes{Enter}");
    await expect.element(sheet.getByRole("button", { name: "Make it 7" })).toBeVisible();
    await expect.element(sheet.getByRole("group", { name: "Add a" })).not.toBeInTheDocument();
    const another = sheet.getByRole("button", { name: "Add a new row" });
    await vi.waitFor(async () => {
      another.element().focus();
      await userEvent.keyboard("{Enter}");
      expect(another.query()).toBeNull();
    });
    await expect.element(sheet.getByRole("textbox", { name: "Item" })).toHaveFocus();
  });

  it("keeps the words when you leave, and drops them with the cross", async () => {
    const sheet = await openSheet();
    await userEvent.keyboard("Call the bank");
    await sheet.getByRole("button", { name: "To-do" }).click();
    await userEvent.keyboard("{Escape}");
    await page.getByRole("button", { name: "Call the bank Not added yet" }).click();
    await expect
      .element(sheet.getByRole("textbox", { name: "To-do" }))
      .toHaveValue("Call the bank");
    await sheet.getByRole("button", { name: "Close and discard" }).click();
    await expect.element(page.getByRole("button", { name: "Add something" })).toBeVisible();
  });

  it("hides the other kinds' details from everyone, not only from sight", async () => {
    const sheet = await openSheet();
    await expect.element(sheet.getByRole("button", { name: "Who Anyone" })).not.toBeInTheDocument();
    await sheet.getByRole("button", { name: "Chore" }).click();
    await expect.element(sheet.getByRole("button", { name: "Who Anyone" })).toBeVisible();
    await expect.element(sheet.getByText("Common items")).not.toBeVisible();
  });

  it("says what's wrong with a name, and adds the chore once it's right", async () => {
    const sheet = await openSheet();
    await sheet.getByRole("button", { name: "Chore" }).click();
    await sheet.getByRole("button", { name: "Add chore" }).click();
    await expect
      .element(sheet.getByRole("textbox", { name: "Chore" }))
      .toHaveAccessibleDescription("Give the chore a name.");
    await userEvent.keyboard("Take out the bins{Enter}");
    await expect.element(sheet).not.toBeInTheDocument();
    await vi.waitFor(() => expect(api.createChore).toHaveBeenCalledOnce());
  });
});
