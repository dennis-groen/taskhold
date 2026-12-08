// What to-do changes do to the list. Showing, rolling back, ordering and keeping changes on the
// device are lib/offline-changes.ts's, and tested there.
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { offerUndo } from "@/lib/feedback.ts";
import { registerChanges, runChange } from "@/lib/offline-changes.ts";

import type { Todo } from "./todos.api.ts";
import { todoChanges } from "./todos.changes.ts";
import { todosQuery } from "./todos.queries.ts";

const api = vi.hoisted(() => ({
  createTodo: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  updateTodo: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  deleteTodo: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  moveToChores: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock("./todos.api.ts", () => ({ ...api, clearDoneTodos: vi.fn(), fetchTodos: vi.fn() }));
vi.mock("@/lib/feedback.ts", () => ({ changeFailed: vi.fn(), offerUndo: vi.fn() }));

const post: Todo = {
  id: "post",
  name: "Post the letter",
  notes: "Stamp in the drawer",
  dueOn: "2026-11-10",
  done: true,
  doneAt: "2026-11-09T10:00:00Z",
  createdAt: "2026-11-08T10:00:00Z",
};

function appClient() {
  const queryClient = new QueryClient();
  registerChanges(queryClient, todoChanges);
  queryClient.setQueryData(todosQuery().queryKey, [post]);
  return queryClient;
}

beforeEach(() => {
  vi.resetAllMocks();
  api.createTodo.mockResolvedValue({});
  api.updateTodo.mockResolvedValue({});
  api.deleteTodo.mockResolvedValue({});
  api.moveToChores.mockResolvedValue({});
});

describe("to-do changes", () => {
  it("runs adds and updates in the order they were made", () => {
    expect(todoChanges.add.ordered).toBe(true);
    expect(todoChanges.update.ordered).toBe(true);
    expect(todoChanges.edit.ordered).toBe(true);
  });

  it("brings a deleted to-do back as it was, done and all, when someone taps Undo", async () => {
    const queryClient = appClient();
    await runChange(queryClient, todoChanges.remove, "post", { message: "Deleted" });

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
