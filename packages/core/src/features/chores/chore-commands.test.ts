import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { offerUndo } from "../../lib/feedback.ts";
import { registerChanges } from "../../lib/offline-changes.ts";
import type { RepeatInput } from "../../lib/repeat-rules.ts";

import type { Chore, ChoreInput } from "./chores.api.ts";
import { choreChanges } from "./chores.changes.ts";
import { choreActionCommands, deletedChores, manageChoreCommands } from "./chore-commands.ts";
import { choresQuery } from "./chores.queries.ts";

const api = vi.hoisted(() => ({
  completeChore: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  skipChore: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  undoCompletion: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  updateChore: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  createChore: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  deleteChore: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  clearDoneChores: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock("./chores.api.ts", () => ({ ...api, fetchChores: vi.fn(), fetchChore: vi.fn() }));
vi.mock("../../lib/feedback.ts", () => ({ changeFailed: vi.fn(), offerUndo: vi.fn() }));

const sam = { id: "sam", name: "Sam Jones", image: "https://example.com/sam.png" };
const members = [sam, { id: "me", name: "Me", image: null }];
const bins: Chore = {
  id: "bins",
  name: "Bins out",
  notes: "Blue one this week",
  repeat: { kind: "rolling", every: 1, unit: "week" },
  dueOn: "2026-11-09",
  assignee: null,
  lastCompletion: null,
  done: false,
  held: false,
  heldFrom: null,
};
const asInput = (chore: Chore): ChoreInput => ({
  name: chore.name,
  notes: chore.notes,
  repeat: chore.repeat,
  dueOn: chore.dueOn,
  assigneeId: chore.assignee?.id ?? null,
});

function appClient(chores: Chore[] = [bins]) {
  const queryClient = new QueryClient();
  registerChanges(queryClient, choreChanges);
  queryClient.setQueryData(choresQuery().queryKey, chores);
  return queryClient;
}

function shown(queryClient: QueryClient, id = "bins") {
  return queryClient.getQueryData(choresQuery().queryKey)?.find((chore) => chore.id === id);
}

function onScreen(queryClient: QueryClient) {
  const cached = queryClient.getQueryData(choresQuery().queryKey) ?? [];
  return deletedChores.onScreen(queryClient, cached).map((chore) => chore.id);
}

function lastOffer() {
  const call = vi.mocked(offerUndo).mock.lastCall;
  if (!call) throw new Error("No Undo was offered");
  const [message, undo, options] = call;
  return { message, detail: options?.detail, undo, close: () => options?.onCommit?.() };
}

beforeEach(() => {
  vi.resetAllMocks();
  for (const send of Object.values(api)) send.mockResolvedValue({});
});

describe("saving a chore", () => {
  it("sends only the fields that changed, with who the new assignee is to show", async () => {
    const queryClient = appClient();
    manageChoreCommands(queryClient, members).save(bins, {
      ...asInput(bins),
      name: "Bins and recycling",
      assigneeId: "sam",
    });

    await vi.waitFor(
      () =>
        expect(api.updateChore).toHaveBeenCalledExactlyOnceWith("bins", {
          name: "Bins and recycling",
          assigneeId: "sam",
        }),
      { interval: 1 },
    );
    expect(shown(queryClient)?.assignee).toEqual(sam);
  });

  it("sends notes when they changed, and shows them straight away", async () => {
    const queryClient = appClient();
    const notes = "Green one this week";
    manageChoreCommands(queryClient, members).save(bins, { ...asInput(bins), notes });

    await vi.waitFor(
      () => expect(api.updateChore).toHaveBeenCalledExactlyOnceWith("bins", { notes }),
      { interval: 1 },
    );
    expect(shown(queryClient)?.notes).toBe(notes);
  });

  it("leaves out notes this phone hasn't seen, as its copy was saved by an app from before them", async () => {
    const saved = structuredClone(bins);
    Reflect.deleteProperty(saved, "notes");
    const input = { ...asInput(bins), notes: null, name: "Bins" };
    manageChoreCommands(appClient([saved]), members).save(saved, input);

    await vi.waitFor(
      () => expect(api.updateChore).toHaveBeenCalledExactlyOnceWith("bins", { name: "Bins" }),
      { interval: 1 },
    );
  });

  it("sends a fixed rule again when its date moves, so it's anchored on the new day", async () => {
    const repeat: RepeatInput = { kind: "fixed", unit: "week", every: 1, days: [1] };
    const fixed: Chore = {
      ...bins,
      repeat: { kind: "fixed", unit: "week", every: 1, days: [1], anchor: "2026-11-09" },
    };
    manageChoreCommands(appClient([fixed]), members).save(fixed, {
      ...asInput(fixed),
      repeat,
      dueOn: "2026-11-16",
    });

    await vi.waitFor(
      () =>
        expect(api.updateChore).toHaveBeenCalledExactlyOnceWith("bins", {
          dueOn: "2026-11-16",
          repeat,
        }),
      { interval: 1 },
    );
  });
});

describe("doing chores", () => {
  const lastCompletion = {
    id: "entry",
    completedBy: { id: "sam", name: "Sam Jones" },
    completedOn: "2026-11-02",
    skipped: false,
    createdAt: "2026-11-02T08:00:00Z",
  };

  it("puts a chore off from the date and last time it shows", async () => {
    const chore = { ...bins, lastCompletion };
    choreActionCommands(appClient([chore]), sam).putOff(chore, "2026-11-09");
    const sent = { dueOn: "2026-11-10", ifDueOn: "2026-11-09", ifLastOn: "2026-11-02" };
    await vi.waitFor(() => expect(api.updateChore).toHaveBeenCalledExactlyOnceWith("bins", sent), {
      interval: 1,
    });
  });

  it("ticks and skips with an id for the entry and the last time it shows, and Undo names that id", async () => {
    const chore = { ...bins, lastCompletion };
    const commands = choreActionCommands(appClient([chore]), sam);
    const entryId = commands.markDone(chore, "2026-11-09").lastCompletion?.id;
    const sent = { today: "2026-11-09", entryId, lastOn: "2026-11-02" };
    await vi.waitFor(
      () => expect(api.completeChore).toHaveBeenCalledExactlyOnceWith("bins", sent),
      {
        interval: 1,
      },
    );
    commands.skip(chore, "2026-11-09");
    await vi.waitFor(() => expect(api.skipChore).toHaveBeenCalledOnce(), { interval: 1 });
    const skip = api.skipChore.mock.lastCall?.[1];
    expect(skip).toMatchObject({ today: "2026-11-09", lastOn: "2026-11-02" });
    expect(skip).toHaveProperty("entryId");
    expect(skip).not.toHaveProperty("entryId", entryId);
    commands.undo("bins", "entry");
    await vi.waitFor(
      () => expect(api.undoCompletion).toHaveBeenCalledExactlyOnceWith("bins", "entry"),
      { interval: 1 },
    );
  });
});

describe("deleting chores", () => {
  it("takes the chore off the screen at once, before anything is sent", () => {
    const queryClient = appClient();
    manageChoreCommands(queryClient, members).remove(bins);

    expect(onScreen(queryClient)).toEqual([]);
    expect(lastOffer().message).toBe("Bins out deleted");
    expect(api.deleteChore).not.toHaveBeenCalled();
  });

  it("shows it again on Undo, and never sends the delete", async () => {
    const queryClient = appClient();
    manageChoreCommands(queryClient, members).remove(bins);

    lastOffer().undo();

    expect(onScreen(queryClient)).toEqual(["bins"]);
    await Promise.resolve();
    expect(api.deleteChore).not.toHaveBeenCalled();
  });

  it("sends the delete once the toast closes, keeping it off the screen until that's saved", async () => {
    const queryClient = appClient();
    let saved!: () => void;
    api.deleteChore.mockReturnValue(new Promise((resolve) => (saved = () => resolve({}))));
    const watched = vi.fn();
    deletedChores.watch(queryClient, watched);
    manageChoreCommands(queryClient, members).remove(bins);

    lastOffer().close();
    await vi.waitFor(() => expect(api.deleteChore).toHaveBeenCalledExactlyOnceWith("bins"), {
      interval: 1,
    });
    expect(onScreen(queryClient)).toEqual([]);

    watched.mockClear();
    saved();
    await vi.waitFor(() => expect(watched).toHaveBeenCalled(), { interval: 1 });
    expect(shown(queryClient)).toBeUndefined();
    queryClient.setQueryData(choresQuery().queryKey, [bins]);
    expect(onScreen(queryClient)).toEqual(["bins"]);
  });

  it("keeps it off the screen when a housemate's refetch brings it back meanwhile", () => {
    const queryClient = appClient();
    manageChoreCommands(queryClient, members).remove(bins);
    lastOffer().close();

    queryClient.setQueryData(choresQuery().queryKey, [bins]);

    expect(onScreen(queryClient)).toEqual([]);
  });

  it("shows it again when the delete fails", async () => {
    const queryClient = appClient();
    api.deleteChore.mockRejectedValue(new Error("Server error"));
    manageChoreCommands(queryClient, members).remove(bins);

    lastOffer().close();

    await vi.waitFor(() => expect(onScreen(queryClient)).toEqual(["bins"]), { interval: 1 });
  });

  it("clears the done chores one by one, and counts them", async () => {
    const done = [
      { ...bins, done: true },
      { ...bins, id: "plants", done: true },
    ];
    const queryClient = appClient([...done, { ...bins, id: "dishes" }]);
    manageChoreCommands(queryClient, members).clearDone(done);

    expect(lastOffer().message).toBe("2 chores cleared");
    expect(onScreen(queryClient)).toEqual(["dishes"]);
    lastOffer().close();
    await vi.waitFor(() => expect(api.deleteChore).toHaveBeenCalledTimes(2), { interval: 1 });
    expect(api.deleteChore).toHaveBeenCalledWith("bins");
    expect(api.deleteChore).toHaveBeenCalledWith("plants");
    expect(api.clearDoneChores).not.toHaveBeenCalled();
  });

  it("holds a chore only on the client it was deleted on", () => {
    const deletedOn = appClient();
    const other = appClient();
    manageChoreCommands(deletedOn, members).remove(bins);

    expect(onScreen(deletedOn)).toEqual([]);
    expect(onScreen(other)).toEqual(["bins"]);
  });

  it("gives back the same list when nothing on it is held, so renders stay stable", () => {
    const queryClient = appClient();
    const chores = [bins];

    expect(deletedChores.onScreen(queryClient, chores)).toBe(chores);
  });
});
