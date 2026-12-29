// What each offline change sends to the API, written to contract/offline-changes.json. Phones keep
// changes waiting with their variables, and an older app sends them its own way, so the API's
// contract test (apps/api/src/app.contract.test.ts) replays every request in that file, and in
// main's copy of it, and fails if the API now turns one down as invalid. Every change needs an
// example here (the types insist); give a new one variables a phone could really hold.
// After changing a change's variables or what it sends: pnpm contract:update.
import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { awayChanges } from "@/features/away/away.changes.ts";
import { choreChanges } from "@/features/chores/chores.changes.ts";
import { houseInfoChanges } from "@/features/house-info/house-info.changes.ts";
import { mealChanges } from "@/features/meals/meals.changes.ts";
import { shoppingChanges } from "@/features/shopping/shopping.changes.ts";
import { todoChanges } from "@/features/todos/todos.changes.ts";
import { registerAllChanges, type Change } from "@/lib/offline-changes.ts";
import { photoStore } from "@/lib/photo-store.ts";

// From this file, where toMatchFileSnapshot looks
const FILE = "../../../contract/offline-changes.json";

// Ids the API won't find, except where a change makes the thing itself
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const LIST = id(1);
const ITEM = id(2);
const CHORE = id(3);
const TICK = id(11);
const TRIP = id(4);
const OWN_TRIP = id(5);
const ENTRY = id(6);
const PLANNED = id(7);
const MEAL = id(8);
const TODO = id(9);
const PHOTO = id(10);
const ME = { id: "user-1", name: "Ana" };
const DAY = "2026-12-16";

const CHANGES = {
  away: awayChanges,
  chores: choreChanges,
  "house-info": houseInfoChanges,
  meals: mealChanges,
  shopping: shoppingChanges,
  todos: todoChanges,
};

type VarsOf<C> = C extends Change<infer Vars> ? Vars : never;
type Examples = {
  [Area in keyof typeof CHANGES]: {
    [Name in keyof (typeof CHANGES)[Area]]: VarsOf<(typeof CHANGES)[Area][Name]>;
  };
};

const trip = { firstDay: DAY, lastDay: "2026-12-20", memberIds: [ME.id] };
const wifi = {
  kind: "wifi" as const,
  fields: { network: "Home", password: "secret", security: "WPA" as const },
  sensitive: false,
};
const plan = { id: PLANNED, day: DAY, meal: { id: MEAL, name: "Soup" }, cookId: null, cook: null };

const EXAMPLES: Examples = {
  away: {
    set: { id: TRIP, ...trip },
    change: { tripId: TRIP, changes: { lastDay: "2026-12-22" } },
    rejoin: { tripId: TRIP, memberId: ME.id, ownTripId: OWN_TRIP },
    comeHomeAlone: { tripId: TRIP, today: DAY, memberId: ME.id, ownTripId: OWN_TRIP },
    end: { tripId: TRIP, today: DAY },
    cancel: { tripId: TRIP },
  },
  chores: {
    complete: { choreId: CHORE, on: DAY, by: ME, entryId: TICK, lastOn: null },
    takeBack: { choreId: CHORE, entryId: TICK },
    undo: CHORE,
    skip: { choreId: CHORE, today: DAY, by: ME, entryId: TICK, lastOn: null },
    putOff: { choreId: CHORE, dueOn: "2026-12-17", ifDueOn: DAY, ifLastOn: null },
    moveDueDate: { choreId: CHORE, dueOn: DAY, ifDueOn: "2026-12-17", ifLastOn: null },
    add: {
      id: CHORE,
      name: "Bins",
      repeat: { kind: "fixed", unit: "week", every: 1, days: [2] },
      dueOn: "2026-12-22",
      assigneeId: null,
      assignee: null,
    },
    edit: { choreId: CHORE, changes: { name: "Bins out", repeat: { every: 2, unit: "week" } } },
    remove: CHORE,
    clearDone: null,
  },
  "house-info": {
    add: { id: ENTRY, content: wifi, by: ME.id },
    edit: { id: ENTRY, content: wifi, by: ME.id },
    remove: ENTRY,
    leaveAsIs: { leftAt: "2026-12-16T10:00:00Z" },
    restore: [
      {
        id: ENTRY,
        ...wifi,
        title: "Wi-Fi",
        lines: [],
        updatedBy: ME.id,
        updatedAt: "2026-12-16T10:00:00Z",
        createdAt: "2026-12-15T10:00:00Z",
      },
    ],
  },
  meals: {
    plan,
    move: { id: PLANNED, day: "2026-12-17" },
    setCook: { id: PLANNED, cook: { id: ME.id, name: ME.name, image: null } },
    clear: PLANNED,
    edit: { id: MEAL, name: "Leek soup", ingredients: ["leeks"], note: null },
    forget: MEAL,
    restoreDay: { day: DAY, clearId: PLANNED, was: plan },
    remember: MEAL,
    moveBack: { id: PLANNED, day: DAY },
  },
  shopping: {
    createList: { id: LIST, name: "Groceries" },
    renameList: { listId: LIST, name: "Food" },
    deleteList: { listId: LIST },
    toggle: { listId: LIST, itemId: ITEM, checked: true, by: ME },
    edit: { listId: LIST, itemId: ITEM, changes: { name: "Oat milk", quantity: "2" } },
    add: { listId: LIST, id: ITEM, name: "Milk", quantity: null, by: ME },
    remove: { listId: LIST, itemId: ITEM },
    clearChecked: { listId: LIST, shopperId: "person", joinedAt: "2026-11-01T12:00:00Z" },
    forgetHistory: { names: ["milk"] },
    moveToAisle: { name: "milk", label: "Milk", aisle: "Dairy & Eggs" },
    sortAisles: { listId: LIST, order: ["Produce", "Dairy & Eggs"] },
    placeAisle: { name: "milk", label: "Milk", aisle: null },
    orderAisles: { listId: LIST, order: null },
    switchAisles: { listId: LIST, sortByAisle: false },
    sortByAisle: { listId: LIST, sortByAisle: null },
    // The photo itself waits in photo-store.ts, where beforeEach puts one
    addPhoto: { listId: LIST, itemId: ITEM, photoId: PHOTO },
    removePhoto: { listId: LIST, itemId: ITEM },
    restore: {
      listId: LIST,
      items: [
        {
          id: ITEM,
          name: "Milk",
          quantity: null,
          checked: true,
          checkedAt: "2026-12-16T10:00:00Z",
          checkedBy: ME,
          addedBy: ME,
          createdAt: "2026-12-15T10:00:00Z",
          photoId: null,
        },
      ],
    },
  },
  todos: {
    add: { id: TODO, name: "Call the plumber", notes: null, dueOn: null },
    update: { id: TODO, done: true },
    edit: {
      id: TODO,
      name: "Call the plumber today",
      notes: "Before noon",
      dueOn: DAY,
      repeat: { kind: "fixed", unit: "month", every: 1, week: 1, weekday: 1 },
    },
    complete: { id: TODO, on: DAY },
    skip: { id: TODO, on: DAY },
    takeBack: { id: TODO, on: DAY, skipped: false },
    putOff: { id: TODO, dueOn: DAY, ifDueOn: "2026-12-15" },
    remove: TODO,
    clearDone: null,
    moveToChores: TODO,
    restore: [
      {
        id: TODO,
        name: "Call the plumber",
        notes: null,
        dueOn: null,
        done: true,
        doneAt: "2026-12-16T10:00:00Z",
        repeat: null,
        lastDoneOn: null,
        lastMove: null,
        createdAt: "2026-12-15T10:00:00Z",
      },
    ],
  },
};

type Sent = { method: string; path: string; body: unknown };
type Entry = { change: string; vars: unknown; requests: Sent[] };

let sent: Sent[] = [];

beforeEach(async () => {
  sent = [];
  await photoStore.put(
    PHOTO,
    new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" }),
  );
  // The API is the boundary: record what reaches it, and answer every request with an OK and a chore
  // that says nothing, which the chore requests read
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const request = new Request(new URL(url, "http://app.test"), init);
    const text = await request.text();
    const { pathname, search } = new URL(request.url);
    // A photo is recorded by what it is, not its bytes
    const photo = request.headers.get("content-type")?.startsWith("image/");
    const body: unknown = photo
      ? `<${request.headers.get("content-type")}>`
      : text
        ? JSON.parse(text)
        : null;
    sent.push({ method: request.method, path: pathname + search, body });
    return Response.json({ chore: {} });
  });
});

afterEach(() => vi.unstubAllGlobals());

/** Every change, sent with its example the way a phone sends a saved one, as its requests */
async function record(): Promise<Entry[]> {
  const queryClient = new QueryClient();
  registerAllChanges(queryClient, CHANGES);
  const entries: Entry[] = [];
  for (const [area, changes] of Object.entries(CHANGES)) {
    const named: Record<string, Change<never>> = changes;
    for (const [name, { key }] of Object.entries(named)) {
      const vars: unknown = Reflect.get(Reflect.get(EXAMPLES, area), name);
      sent = [];
      const mutation = queryClient.getMutationCache().build(queryClient, { mutationKey: key });
      // An empty answer can't satisfy every caller; only the requests matter here
      await mutation.execute(vars).catch(() => {});
      entries.push({ change: `${key[0]}/${key[2]}`, vars, requests: sent });
    }
  }
  return entries.toSorted((a, b) => a.change.localeCompare(b.change));
}

describe("offline changes contract", () => {
  it("has an example for every change, and each sends at least one request", async () => {
    const entries = await record();
    expect(
      entries.filter((entry) => entry.requests.length === 0).map((entry) => entry.change),
    ).toEqual([]);
  });

  it("matches contract/offline-changes.json (pnpm contract:update writes it)", async () => {
    await expect(`${JSON.stringify(await record(), null, 2)}\n`).toMatchFileSnapshot(FILE);
  });
});
