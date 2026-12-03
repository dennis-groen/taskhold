// What each thing a person does to their to-dos sends and says. What the changes do to the list
// is todos.changes.test.ts's.
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { notifyAction, offerUndo } from "@/lib/feedback.ts";
import { registerChanges } from "@/lib/offline-changes.ts";

import type { Todo } from "./todos.api.ts";
import { todoChanges } from "./todos.changes.ts";
import { todoCommands } from "./todo-commands.ts";
import { todosQuery } from "./todos.queries.ts";

const api = vi.hoisted(() => ({
  createTodo: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  updateTodo: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  deleteTodo: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  clearDoneTodos: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  moveToChores: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock("./todos.api.ts", () => ({ ...api, fetchTodos: vi.fn() }));
vi.mock("@/lib/feedback.ts", () => ({
  changeFailed: vi.fn(),
  offerUndo: vi.fn(),
  notifyAction: vi.fn(),
}));

const post: Todo = {
  id: "post",
  name: "Post the letter",
  notes: "Stamp in the drawer",
  dueOn: null,
  done: true,
  doneAt: "2026-11-09T10:00:00Z",
  createdAt: "2026-11-08T10:00:00Z",
};
const call: Todo = { ...post, id: "call", name: "Call the dentist", notes: null, done: false };

function appClient(todos: Todo[] = [post, call]) {
  const queryClient = new QueryClient();
  registerChanges(queryClient, todoChanges);
  queryClient.setQueryData(todosQuery().queryKey, todos);
  return queryClient;
}

/** Lets the change's send and what follows it run */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  vi.resetAllMocks();
  for (const send of Object.values(api)) send.mockResolvedValue({});
});

describe("deleting a to-do", () => {
  it("says which one went, with Undo", async () => {
    todoCommands(appClient()).remove("post");
    await settled();

    expect(offerUndo).toHaveBeenCalledExactlyOnceWith(
      "Post the letter deleted",
      expect.any(Function),
      expect.anything(),
    );
    expect(api.deleteTodo).toHaveBeenCalledExactlyOnceWith("post");
  });

  it("does nothing for a to-do that's already gone", async () => {
    todoCommands(appClient()).remove("gone");
    await settled();

    expect(api.deleteTodo).not.toHaveBeenCalled();
    expect(offerUndo).not.toHaveBeenCalled();
  });
});

describe("clearing done to-dos", () => {
  it("counts what it cleared", async () => {
    const done = { ...call, id: "bins", done: true };
    todoCommands(appClient([post, call, done])).clearDone();
    await settled();

    expect(vi.mocked(offerUndo).mock.lastCall?.[0]).toBe("2 to-dos cleared");
  });

  it("says one in the singular", async () => {
    todoCommands(appClient()).clearDone();
    await settled();

    expect(vi.mocked(offerUndo).mock.lastCall?.[0]).toBe("1 to-do cleared");
  });

  it("does nothing when none are done", async () => {
    todoCommands(appClient([call])).clearDone();
    await settled();

    expect(api.clearDoneTodos).not.toHaveBeenCalled();
    expect(offerUndo).not.toHaveBeenCalled();
  });
});

describe("moving a to-do to chores", () => {
  it("says it's shared now and that its notes were deleted, with a way to see it", async () => {
    const queryClient = appClient();
    const view = vi.fn();
    todoCommands(queryClient).moveToChores("post", view);
    await settled();

    expect(notifyAction).toHaveBeenCalledExactlyOnceWith(
      "Moved to Chores",
      { label: "View", onClick: view },
      "Post the letter is shared with everyone now. Its notes were deleted.",
    );
  });

  it("leaves out the notes when it had none", async () => {
    todoCommands(appClient()).moveToChores("call", vi.fn());
    await settled();

    expect(vi.mocked(notifyAction).mock.lastCall?.[2]).toBe(
      "Call the dentist is shared with everyone now.",
    );
  });

  it("refetches the household's chores once the API has made the chore", async () => {
    const queryClient = appClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    todoCommands(queryClient).moveToChores("post", vi.fn());
    await settled();

    expect(api.moveToChores).toHaveBeenCalledExactlyOnceWith("post");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["chores"] });
  });

  it("leaves the chores alone when the move fails", async () => {
    api.moveToChores.mockRejectedValue(new Error("offline"));
    const queryClient = appClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    todoCommands(queryClient).moveToChores("post", vi.fn());
    await settled();

    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ["chores"] });
  });
});

describe("saving a to-do", () => {
  it("sends only the fields that changed", async () => {
    todoCommands(appClient()).save("call", {
      name: "Call the dentist",
      notes: "Ask about Friday",
      dueOn: null,
    });

    await vi.waitFor(() =>
      expect(api.updateTodo).toHaveBeenCalledExactlyOnceWith("call", { notes: "Ask about Friday" }),
    );
  });

  it("sends nothing when nothing changed", async () => {
    todoCommands(appClient()).save("call", { name: "Call the dentist", notes: null, dueOn: null });
    await settled();

    expect(api.updateTodo).not.toHaveBeenCalled();
  });
});

describe("adding a to-do", () => {
  it("gives it an id of its own", async () => {
    todoCommands(appClient([])).add({ name: "Water plants", notes: null, dueOn: null });

    await vi.waitFor(() =>
      expect(api.createTodo).toHaveBeenCalledExactlyOnceWith({
        id: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown,
        name: "Water plants",
        notes: null,
        dueOn: null,
      }),
    );
  });
});
