// What each thing a person does to the household's chores sends and says. What the changes do to
// the list is chores.changes.test.ts's; what each action would do to a chore is chore-actions'.
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { offerUndo } from "@/lib/feedback.ts";
import { registerChanges } from "@/lib/offline-changes.ts";

import type { Chore, ChoreInput, RepeatInput } from "./chores.api.ts";
import { choreChanges } from "./chores.changes.ts";
import { manageChoreCommands } from "./chore-commands.ts";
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
vi.mock("@/lib/feedback.ts", () => ({ changeFailed: vi.fn(), offerUndo: vi.fn() }));

const sam = { id: "sam", name: "Sam Jones", image: "https://example.com/sam.png" };
const members = [sam, { id: "me", name: "Me", image: null }];
const bins: Chore = {
  id: "bins",
  name: "Bins out",
  repeat: { kind: "rolling", every: 1, unit: "week" },
  dueOn: "2026-11-09",
  assignee: null,
  lastCompletion: null,
  done: false,
};
const asInput = (chore: Chore): ChoreInput => ({
  name: chore.name,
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

/** What the last Undo toast offered: its text, Undo, and what runs once it closes without Undo */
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

describe("deleting chores", () => {
  it("waits for the Undo toast to close before sending the delete", async () => {
    manageChoreCommands(appClient(), members).remove(bins);

    expect(lastOffer().message).toBe("Bins out deleted");
    expect(api.deleteChore).not.toHaveBeenCalled();
    lastOffer().close();
    await vi.waitFor(() => expect(api.deleteChore).toHaveBeenCalledExactlyOnceWith("bins"), {
      interval: 1,
    });
  });

  it("clears the done chores one by one, and counts them", async () => {
    const done = [
      { ...bins, done: true },
      { ...bins, id: "plants", done: true },
    ];
    manageChoreCommands(appClient(done), members).clearDone(done);

    expect(lastOffer().message).toBe("2 chores cleared");
    lastOffer().close();
    await vi.waitFor(() => expect(api.deleteChore).toHaveBeenCalledTimes(2), { interval: 1 });
    expect(api.clearDoneChores).not.toHaveBeenCalled();
  });
});
