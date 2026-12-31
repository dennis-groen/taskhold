import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { offerUndo } from "../../lib/feedback.ts";
import { registerChanges, runChange } from "../../lib/offline-changes.ts";
import type { RepeatInput } from "../../lib/repeat-rules.ts";

import type { Chore } from "./chores.api.ts";
import { choreChanges } from "./chores.changes.ts";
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

const me = { id: "me", name: "Me" };
const bins: Chore = {
  id: "bins",
  name: "Bins out",
  notes: null,
  repeat: { kind: "rolling", every: 1, unit: "week" },
  dueOn: "2026-11-09",
  assignee: null,
  lastCompletion: null,
  done: false,
  held: false,
  heldFrom: null,
};

function appClient(chores: Chore[] = [bins]) {
  const queryClient = new QueryClient();
  registerChanges(queryClient, choreChanges);
  queryClient.setQueryData(choresQuery().queryKey, chores);
  return queryClient;
}

function shown(queryClient: QueryClient) {
  return queryClient.getQueryData(choresQuery().queryKey)?.[0];
}

function tapUndo() {
  const onUndo = vi.mocked(offerUndo).mock.lastCall?.[1];
  if (!onUndo) throw new Error("No Undo was offered");
  onUndo();
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("marking a chore done", () => {
  it("moves a repeating chore on straight away, and Undo takes it back", async () => {
    const queryClient = appClient();
    api.completeChore.mockResolvedValue({});
    api.undoCompletion.mockResolvedValue({ ...bins, history: [] });
    const done = { choreId: "bins", on: "2026-11-09", by: me, entryId: "mine", lastOn: null };

    await runChange(queryClient, choreChanges.complete, done, { message: "Bins out done." });
    expect(shown(queryClient)?.dueOn).toBe("2026-11-16");
    expect(shown(queryClient)?.lastCompletion?.id).toBe("mine");
    const sent = { today: "2026-11-09", entryId: "mine", lastOn: null };
    expect(api.completeChore).toHaveBeenCalledExactlyOnceWith("bins", sent);

    tapUndo();
    await vi.waitFor(() => expect(shown(queryClient)?.dueOn).toBe("2026-11-09"), { interval: 1 });
    expect(api.undoCompletion).toHaveBeenCalledExactlyOnceWith("bins", "mine");
  });

  it("offers no Undo when it was done already today, which would take back that time", async () => {
    const doneToday: Chore = {
      ...bins,
      dueOn: "2026-11-16",
      lastCompletion: {
        id: "earlier",
        completedBy: me,
        completedOn: "2026-11-09",
        skipped: false,
        createdAt: "2026-11-09T08:00:00Z",
      },
    };
    const queryClient = appClient([doneToday]);
    api.completeChore.mockResolvedValue({});

    await runChange(
      queryClient,
      choreChanges.complete,
      { choreId: "bins", on: "2026-11-09", by: me, entryId: "mine", lastOn: "2026-11-09" },
      { message: "Bins out done." },
    );
    expect(offerUndo).not.toHaveBeenCalled();
  });
});

describe("a change that waited while a housemate did the chore", () => {
  const doneLater: Chore = {
    ...bins,
    dueOn: "2026-11-17",
    lastCompletion: {
      id: "later",
      completedBy: { id: "noor", name: "Noor" },
      completedOn: "2026-11-10",
      skipped: false,
      createdAt: "2026-11-10T08:00:00Z",
    },
  };
  const tick = { choreId: "bins", on: "2026-11-09", by: me, entryId: "mine", lastOn: null };
  const putOff = { choreId: "bins", dueOn: "2026-11-10", ifDueOn: "2026-11-09", ifLastOn: null };

  it("leaves the chore as the housemate's tick left it, and offers no Undo", async () => {
    const queryClient = appClient([doneLater]);
    const toast = { message: "Bins out done." };
    await runChange(queryClient, choreChanges.complete, tick, toast);
    await runChange(queryClient, choreChanges.putOff, putOff);
    expect(shown(queryClient)).toEqual(doneLater);
    expect(offerUndo).not.toHaveBeenCalled();
  });

  it("still moves the date for a put-off, or its Undo, waiting from an older app, sent without what it saw", async () => {
    const queryClient = appClient([doneLater]);
    api.updateChore.mockResolvedValue({});
    const putOffBefore = { choreId: "bins", dueOn: "2026-11-11" };
    await runChange(queryClient, choreChanges.putOff, putOffBefore);
    expect(shown(queryClient)?.dueOn).toBe("2026-11-11");
    expect(api.updateChore).toHaveBeenLastCalledWith("bins", { dueOn: "2026-11-11" });

    const undoBefore = { choreId: "bins", dueOn: "2026-11-09" };
    await runChange(queryClient, choreChanges.moveDueDate, undoBefore);
    expect(shown(queryClient)?.dueOn).toBe("2026-11-09");
    expect(api.updateChore).toHaveBeenLastCalledWith("bins", { dueOn: "2026-11-09" });
  });

  it("sends a tick or skip waiting from an older app, which has no entry id or last day", async () => {
    const queryClient = appClient();
    api.completeChore.mockResolvedValue({});
    api.skipChore.mockResolvedValue({ ...bins, history: [] });
    const today = "2026-11-09";
    await runChange(queryClient, choreChanges.complete, { choreId: "bins", on: today, by: me });
    expect(api.completeChore).toHaveBeenCalledExactlyOnceWith("bins", { today });
    await runChange(queryClient, choreChanges.skip, { choreId: "bins", today, by: me });
    expect(api.skipChore).toHaveBeenCalledExactlyOnceWith("bins", { today });
  });

  it("sends an Undo waiting from an older app, which names no entry", async () => {
    const queryClient = appClient([doneLater]);
    api.undoCompletion.mockResolvedValue({ ...bins, history: [] });
    await runChange(queryClient, choreChanges.undo, "bins");
    expect(api.undoCompletion).toHaveBeenCalledExactlyOnceWith("bins");
    expect(shown(queryClient)?.dueOn).toBe("2026-11-09");
  });
});

describe("putting a chore off", () => {
  it("moves it to tomorrow straight away, and Undo puts the old date back", async () => {
    const queryClient = appClient();
    api.updateChore.mockResolvedValue({});

    await runChange(
      queryClient,
      choreChanges.putOff,
      { choreId: "bins", dueOn: "2026-11-10", ifDueOn: "2026-11-09", ifLastOn: null },
      { message: "Bins out moved to tomorrow." },
    );
    expect(shown(queryClient)?.dueOn).toBe("2026-11-10");

    tapUndo();
    await vi.waitFor(
      () =>
        expect(api.updateChore).toHaveBeenLastCalledWith("bins", {
          dueOn: "2026-11-09",
          ifDueOn: "2026-11-10",
          ifLastOn: null,
        }),
      { interval: 1 },
    );
    expect(shown(queryClient)?.dueOn).toBe("2026-11-09");
  });

  it("shows a skip straight away, by the API's own rule, and keeps the API's answer", async () => {
    const queryClient = appClient([{ ...bins, dueOn: "2026-11-05" }]);
    const answer = deferred();
    api.skipChore.mockReturnValue(answer.promise);

    const sent = runChange(queryClient, choreChanges.skip, {
      choreId: "bins",
      today: "2026-11-09",
      by: me,
      entryId: "mine",
      lastOn: null,
    });
    await vi.waitFor(() => expect(shown(queryClient)?.dueOn).toBe("2026-11-16"), { interval: 1 });
    expect(shown(queryClient)?.lastCompletion).toMatchObject({ skipped: true, completedBy: me });
    expect(shown(queryClient)?.done).toBe(false);
    const vars = { today: "2026-11-09", entryId: "mine", lastOn: null };
    expect(api.skipChore).toHaveBeenCalledExactlyOnceWith("bins", vars);

    const saved = { ...bins, dueOn: "2026-11-16", history: [] };
    answer.resolve(saved);
    await sent;
    expect(shown(queryClient)).toEqual({ ...bins, dueOn: "2026-11-16" });
  });
});

describe("adding a chore", () => {
  const added = { id: "gutters", name: "Gutters", repeat: null, dueOn: null, assigneeId: null };

  it("sends and shows its notes, and none for one waiting from an app from before them", async () => {
    const queryClient = appClient([]);
    api.createChore.mockResolvedValue({});
    const notes = "Ladder is in the shed";
    await runChange(queryClient, choreChanges.add, { ...added, notes, assignee: null });
    expect(api.createChore).toHaveBeenLastCalledWith({ ...added, notes });
    expect(shown(queryClient)).toMatchObject({ name: "Gutters", notes });

    const older = appClient([]);
    await runChange(older, choreChanges.add, { ...added, assignee: null });
    expect(api.createChore).toHaveBeenLastCalledWith(added);
    expect(shown(older)?.notes).toBeNull();
  });
});

describe("editing a chore", () => {
  it("starts a chore that stops repeating as not done, like the API does", async () => {
    const withHistory: Chore = {
      ...bins,
      lastCompletion: {
        id: "earlier",
        completedBy: me,
        completedOn: "2026-11-01",
        skipped: false,
        createdAt: "2026-11-01T08:00:00Z",
      },
    };
    const queryClient = appClient([withHistory]);
    api.updateChore.mockResolvedValue({});

    await runChange(queryClient, choreChanges.edit, { choreId: "bins", changes: { repeat: null } });

    expect(shown(queryClient)).toMatchObject({ repeat: null, lastCompletion: null, done: false });
  });

  it("anchors a chore switched to fixed days on its due date, and moves it to its next one when done", async () => {
    const queryClient = appClient();
    api.updateChore.mockResolvedValue({});
    api.completeChore.mockResolvedValue({});
    const rule: RepeatInput = { kind: "fixed", unit: "week", every: 1, days: [1, 4] };

    await runChange(queryClient, choreChanges.edit, {
      choreId: "bins",
      changes: { repeat: rule, dueOn: "2026-11-09" },
    });
    expect(shown(queryClient)?.repeat).toEqual({ ...rule, anchor: "2026-11-09" });

    await runChange(
      queryClient,
      choreChanges.complete,
      { choreId: "bins", on: "2026-11-09", by: me },
      { message: "Bins out done." },
    );
    expect(shown(queryClient)?.dueOn).toBe("2026-11-12");
  });

  it("shows a repeat waiting from an older app, sent without a kind, as rolling", async () => {
    const queryClient = appClient();
    api.updateChore.mockResolvedValue({});

    await runChange(queryClient, choreChanges.edit, {
      choreId: "bins",
      changes: { repeat: { every: 3, unit: "day" } },
    });
    expect(shown(queryClient)?.repeat).toEqual({ kind: "rolling", every: 3, unit: "day" });
  });
});

describe("deleting chores", () => {
  it("runs the writes in order with the other changes", () => {
    for (const change of [
      choreChanges.add,
      choreChanges.edit,
      choreChanges.remove,
      choreChanges.clearDone,
    ]) {
      expect(change.ordered).toBe(true);
    }
  });
});

function deferred() {
  const answer = { resolve: (_value: unknown) => {} };
  const promise = new Promise<unknown>((resolve) => {
    answer.resolve = resolve;
  });
  return { promise, resolve: (value: unknown) => answer.resolve(value) };
}
