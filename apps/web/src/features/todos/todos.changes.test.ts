// What to-do changes do to the list. Showing, rolling back, ordering and keeping changes on the
// device are lib/offline-changes.ts's, and tested there.
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { offerUndo } from "@/lib/feedback.ts";
import { registerChanges, runChange, type Change } from "@/lib/offline-changes.ts";

import type { Todo } from "./todos.api.ts";
import { todoChanges } from "./todos.changes.ts";
import { todosQuery } from "./todos.queries.ts";

const api = vi.hoisted(() => ({
  createTodo: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  updateTodo: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  deleteTodo: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  moveToChores: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  completeTodo: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  skipTodo: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  undoTodoMove: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  clearDoneTodos: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock("./todos.api.ts", () => ({ ...api, fetchTodos: vi.fn() }));
vi.mock("@/lib/feedback.ts", () => ({ changeFailed: vi.fn(), offerUndo: vi.fn() }));
// An older app's tick or untick counts for the day it is on this device, as the API's for its own
vi.mock("@/lib/dates.ts", async (original) => ({
  ...(await original<typeof import("@/lib/dates.ts")>()),
  today: () => "2026-11-09",
}));

const post: Todo = {
  id: "post",
  name: "Post the letter",
  notes: "Stamp in the drawer",
  dueOn: "2026-11-10",
  done: true,
  doneAt: "2026-11-09T10:00:00Z",
  repeat: null,
  lastDoneOn: null,
  lastMove: null,
  createdAt: "2026-11-08T10:00:00Z",
};
/** Every first Monday, a week late on 9 November 2026 */
const rent: Todo = {
  ...post,
  id: "rent",
  name: "Send the rent",
  dueOn: "2026-11-02",
  done: false,
  doneAt: null,
  repeat: {
    kind: "fixed",
    unit: "month",
    every: 1,
    week: 1,
    weekday: 1,
    anchor: "2026-10-05",
  },
  lastDoneOn: "2026-10-05",
};
const DAY = "2026-11-09";

function appClient(todos: Todo[] = [post]) {
  const queryClient = new QueryClient();
  registerChanges(queryClient, todoChanges);
  queryClient.setQueryData(todosQuery().queryKey, todos);
  return queryClient;
}

beforeEach(() => {
  vi.resetAllMocks();
  for (const send of Object.values(api)) send.mockResolvedValue({});
});

describe("to-do changes", () => {
  it("runs adds and updates in the order they were made", () => {
    expect(todoChanges.add.ordered).toBe(true);
    expect(todoChanges.update.ordered).toBe(true);
    expect(todoChanges.edit.ordered).toBe(true);
  });

  it("brings cleared to-dos back as they were, done and all, when someone taps Undo", async () => {
    const queryClient = appClient();
    await runChange(queryClient, todoChanges.clearDone, null, { message: "Cleared" });

    vi.mocked(offerUndo).mock.lastCall?.[1]();
    await vi.waitFor(() => expect(api.updateTodo).toHaveBeenCalled(), { interval: 1 });

    expect(api.createTodo).toHaveBeenCalledExactlyOnceWith({
      id: "post",
      name: "Post the letter",
      notes: "Stamp in the drawer",
      dueOn: "2026-11-10",
    });
    expect(api.updateTodo).toHaveBeenCalledExactlyOnceWith("post", { done: true });
  });
});

/** The one to-do as `change` leaves it on the screen, before the API has answered */
function shownAfter<Vars>(change: Change<Vars>, vars: Vars, before: Todo): Todo | undefined {
  const queryClient = appClient([before]);
  for (const send of Object.values(api)) send.mockReturnValue(new Promise(() => {}));
  void runChange(queryClient, change, vars);
  return queryClient.getQueryData(todosQuery().queryKey)?.[0];
}

describe("a repeating to-do on the screen", () => {
  it("moves to its next day when ticked, past the days it missed", () => {
    expect(shownAfter(todoChanges.complete, { id: "rent", on: DAY }, rent)).toMatchObject({
      dueOn: "2026-12-07",
      done: false,
      lastDoneOn: DAY,
      lastMove: { on: DAY, skipped: false, dueOn: "2026-11-02", lastDoneOn: "2026-10-05" },
    });
  });

  it("moves on when skipped, still last done when it was", () => {
    expect(shownAfter(todoChanges.skip, { id: "rent", on: DAY }, rent)).toMatchObject({
      dueOn: "2026-12-07",
      lastDoneOn: "2026-10-05",
      lastMove: { skipped: true },
    });
  });

  it("goes back to exactly what it was when the tick is taken back", () => {
    const ticked = shownAfter(todoChanges.complete, { id: "rent", on: DAY }, rent);
    expect(
      shownAfter(todoChanges.takeBack, { id: "rent", on: DAY, skipped: false }, ticked ?? post),
    ).toEqual(rent);
  });

  it("keeps its rhythm when put off", () => {
    const vars = { id: "rent", dueOn: "2026-11-10", ifDueOn: "2026-11-02" };
    const putOff = shownAfter(todoChanges.putOff, vars, rent);
    expect(putOff).toEqual({ ...rent, dueOn: "2026-11-10" });
  });

  it("stays where a tick on another device moved it when an older tick, Undo or put-off arrives", () => {
    const ticked = shownAfter(todoChanges.complete, { id: "rent", on: DAY }, rent) ?? post;
    const late = { id: "rent", on: "2026-11-08" };
    expect(shownAfter(todoChanges.complete, late, ticked)).toEqual(ticked);
    expect(shownAfter(todoChanges.skip, late, ticked)).toEqual(ticked);
    for (const move of [
      { ...late, skipped: false },
      { id: "rent", on: DAY, skipped: true },
    ]) {
      expect(shownAfter(todoChanges.takeBack, move, ticked)).toEqual(ticked);
    }
    const putOff = { id: "rent", dueOn: "2026-11-09", ifDueOn: "2026-11-02" };
    expect(shownAfter(todoChanges.putOff, putOff, ticked)).toEqual(ticked);
    // The Undo of a put-off to the very date the tick led to
    const undoPutOff = { id: "rent", dueOn: "2026-11-02", ifDueOn: "2026-12-07" };
    expect(shownAfter(todoChanges.update, undoPutOff, ticked)).toEqual(ticked);
  });

  it("can be ticked again when its date is set back to the day of a tick", () => {
    const ticked = shownAfter(todoChanges.complete, { id: "rent", on: DAY }, rent) ?? post;
    const back = shownAfter(todoChanges.edit, { id: "rent", dueOn: DAY }, ticked) ?? post;
    expect(back).toMatchObject({ dueOn: DAY, lastDoneOn: DAY, lastMove: null });
    expect(shownAfter(todoChanges.complete, { id: "rent", on: DAY }, back)).toMatchObject({
      dueOn: "2026-12-07",
    });
  });

  it("can't take back a tick once its rule changed, as the old date isn't one of the new days", () => {
    const ticked = shownAfter(todoChanges.complete, { id: "rent", on: DAY }, rent) ?? rent;
    const repeat = { kind: "rolling" as const, every: 1, unit: "week" as const };
    expect(shownAfter(todoChanges.edit, { id: "rent", repeat }, ticked)).toMatchObject({
      lastDoneOn: DAY,
      lastMove: null,
    });
  });

  it("can be ticked when it was saved by an app that didn't know to-dos repeat", () => {
    const older = structuredClone(post);
    for (const field of ["repeat", "lastDoneOn", "lastMove"]) Reflect.deleteProperty(older, field);
    const repeat = { kind: "rolling" as const, every: 1, unit: "week" as const };
    const made = shownAfter(todoChanges.edit, { id: "post", repeat }, older) ?? post;
    expect(shownAfter(todoChanges.complete, { id: "post", on: DAY }, made)).toMatchObject({
      dueOn: "2026-11-16",
      lastDoneOn: DAY,
    });
  });

  it("stays open on its date and forgets when it was done once it no longer repeats", () => {
    expect(shownAfter(todoChanges.edit, { id: "rent", repeat: null }, rent)).toEqual({
      ...rent,
      repeat: null,
      lastDoneOn: null,
    });
  });

  it("opens again when a done to-do is made to repeat", () => {
    const repeat = { kind: "rolling" as const, every: 1, unit: "week" as const };
    expect(shownAfter(todoChanges.edit, { id: "post", repeat }, post)).toMatchObject({
      repeat,
      done: false,
      doneAt: null,
    });
  });
});

/** Rent skipped `on` that day, due on `dueOn` after */
const skippedOn = (on: string, dueOn: string) => ({
  ...rent,
  dueOn,
  lastMove: {
    on,
    at: "2026-11-09T09:00:00Z",
    skipped: true,
    dueOn: "2026-11-02",
    lastDoneOn: "2026-10-05",
  },
});

// Where the screen once showed something the API then corrected: each shows what the API answers
describe("what the screen shows is what the API answers", () => {
  it("keeps a skip when an older app unticks, as only a tick is taken back", () => {
    const skipped = skippedOn(DAY, "2026-12-07");
    const shown = shownAfter(todoChanges.update, { id: "rent", done: false }, skipped);
    expect(shown).toEqual(skipped);
  });

  it("ticks one an older app ticks though it was skipped on a later day", () => {
    const skipped = skippedOn("2026-11-10", "2026-12-07");
    const shown = shownAfter(todoChanges.update, { id: "rent", done: true }, skipped);
    expect(shown).toMatchObject({
      dueOn: "2027-01-04",
      lastDoneOn: DAY,
      lastMove: { on: DAY, skipped: false, dueOn: "2026-12-07", lastDoneOn: "2026-10-05" },
    });
  });

  it("marks done a tick of one made a one-off on another device meanwhile", () => {
    const open = { ...post, done: false, doneAt: null };
    expect(shownAfter(todoChanges.complete, { id: "post", on: DAY }, open)).toMatchObject({
      done: true,
    });
  });
});

describe("changes waiting from an app that didn't know to-dos repeat", () => {
  /** A to-do as that app saved it */
  const older = structuredClone(post);
  for (const field of ["repeat", "lastDoneOn", "lastMove"]) Reflect.deleteProperty(older, field);

  it("adds its to-do as a one-off", async () => {
    const queryClient = appClient([]);
    const added = { id: "old", name: "Old", notes: null, dueOn: null };
    await runChange(queryClient, todoChanges.add, added);
    expect(api.createTodo).toHaveBeenCalledExactlyOnceWith(added);
    expect(queryClient.getQueryData(todosQuery().queryKey)).toMatchObject([
      { id: "old", repeat: null, lastDoneOn: null, lastMove: null },
    ]);
  });

  it("leaves the rule alone for an edit waiting from an app that didn't know to-dos repeat", async () => {
    const queryClient = appClient([rent]);
    await runChange(queryClient, todoChanges.edit, { id: "rent", name: "Pay the rent" });
    expect(api.updateTodo).toHaveBeenCalledExactlyOnceWith("rent", { name: "Pay the rent" });
    expect(queryClient.getQueryData(todosQuery().queryKey)).toEqual([
      { ...rent, name: "Pay the rent" },
    ]);
  });

  it("puts back a to-do cleared by an app that didn't know to-dos repeat", async () => {
    const queryClient = appClient([]);
    await runChange(queryClient, todoChanges.restore, [older]);
    expect(api.createTodo).toHaveBeenCalledExactlyOnceWith({
      id: "post",
      name: "Post the letter",
      notes: "Stamp in the drawer",
      dueOn: "2026-11-10",
    });
  });
});
