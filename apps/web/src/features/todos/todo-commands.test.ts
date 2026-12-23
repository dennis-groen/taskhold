// What each thing a person does to their to-dos sends and says. What the changes do to the list
// is todos.changes.test.ts's.
import { onlineManager, QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { changeFailed, offerUndo } from "@/lib/feedback.ts";
import { registerChanges } from "@/lib/offline-changes.ts";

import type { Todo } from "./todos.api.ts";
import { todoChanges } from "./todos.changes.ts";
import { movingTodos, todoCommands } from "./todo-commands.ts";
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
}));

// Sonner without a screen: like the real one, dismissing calls each open toast's onDismiss
vi.mock("sonner", () => {
  let open: (() => void)[] = [];
  const toast = (_message: string, { onDismiss }: { onDismiss: () => void }) =>
    open.push(onDismiss);
  const dismiss = () => {
    const closing = open;
    open = [];
    for (const onDismiss of closing) onDismiss();
  };
  return { toast: Object.assign(toast, { dismiss }) };
});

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

describe("clearing done to-dos", () => {
  it("counts what it cleared", async () => {
    const done = { ...call, id: "bins", done: true };
    todoCommands(appClient([post, call, done])).clearDone();
    await settled();

    expect(vi.mocked(offerUndo).mock.lastCall?.[0]).toBe("2 to-dos cleared");
  });
});

/** The to-dos as the page shows them: those on the device, without the ones on their way to Chores */
const onScreen = (queryClient: QueryClient) =>
  movingTodos.onScreen(queryClient, queryClient.getQueryData(todosQuery().queryKey) ?? []);
const idsOnScreen = (queryClient: QueryClient) => onScreen(queryClient).map((todo) => todo.id);

/** An Undo toast that was offered: Undo, and closing without it (timed out, swiped or replaced) */
function offer(index = -1) {
  const call = vi.mocked(offerUndo).mock.calls.at(index);
  if (!call) throw new Error("No Undo was offered");
  const [message, undo, options] = call;
  return { message, detail: options?.detail, undo, close: () => options?.onCommit?.() };
}

describe("moving a to-do to chores", () => {
  afterEach(() => onlineManager.setOnline(true));

  it("takes it off the screen and offers Undo, saying what happens once that closes", async () => {
    const queryClient = appClient();
    todoCommands(queryClient).moveToChores("post");
    await settled();

    expect(idsOnScreen(queryClient)).toEqual(["call"]);
    expect(offer()).toMatchObject({
      message: "Post the letter moved to Chores",
      detail: "Everyone sees it once this closes, and its notes are deleted.",
    });
    // Closing the app now loses nothing: no change is saved to send, and the to-do is still kept
    expect(api.moveToChores).not.toHaveBeenCalled();
    expect(queryClient.getMutationCache().getAll()).toEqual([]);
    expect(queryClient.getQueryData(todosQuery().queryKey)).toEqual([post, call]);
  });

  it("puts it back exactly as it was on Undo, and never sends the move", async () => {
    const queryClient = appClient();
    todoCommands(queryClient).moveToChores("post");
    offer().undo();
    offer().close();
    await settled();

    expect(onScreen(queryClient)).toEqual([post, call]);
    expect(api.moveToChores).not.toHaveBeenCalled();
  });

  it("moves it once the toast closes, and refetches the household's chores", async () => {
    const queryClient = appClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    todoCommands(queryClient).moveToChores("post");
    offer().close();
    await settled();

    expect(api.moveToChores).toHaveBeenCalledExactlyOnceWith("post");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["chores"] });
    expect(idsOnScreen(queryClient)).toEqual(["call"]);
  });

  it("offers it once for a double tap", async () => {
    const queryClient = appClient();
    const { moveToChores } = todoCommands(queryClient);
    moveToChores("post");
    moveToChores("post");
    offer().close();
    await settled();

    expect(offerUndo).toHaveBeenCalledOnce();
    expect(api.moveToChores).toHaveBeenCalledOnce();
  });

  it("moves it when another toast takes its place, and can still undo that one", async () => {
    // The real toasts, on a stand-in for Sonner
    const { offerUndo: realOffer, loadToasts } =
      await vi.importActual<typeof import("@/lib/feedback.ts")>("@/lib/feedback.ts");
    await loadToasts();
    vi.mocked(offerUndo).mockImplementation(realOffer);
    const queryClient = appClient();
    const { moveToChores } = todoCommands(queryClient);

    moveToChores("post");
    moveToChores("call");
    await settled();
    expect(api.moveToChores).toHaveBeenCalledExactlyOnceWith("post");

    offer().undo();
    await settled();
    expect(idsOnScreen(queryClient)).toEqual(["call"]);
    expect(api.moveToChores).toHaveBeenCalledOnce();
  });

  it("waits for a connection once the toast has closed, staying off the screen", async () => {
    const queryClient = appClient();
    queryClient.mount();
    onlineManager.setOnline(false);
    todoCommands(queryClient).moveToChores("post");
    offer().close();
    await settled();
    expect(api.moveToChores).not.toHaveBeenCalled();
    expect(idsOnScreen(queryClient)).toEqual(["call"]);

    onlineManager.setOnline(true);
    await vi.waitFor(() => expect(api.moveToChores).toHaveBeenCalledExactlyOnceWith("post"));
    queryClient.unmount();
  });

  it("brings it back with a notice when the API turns it down", async () => {
    const queryClient = appClient();
    api.moveToChores.mockRejectedValue(new Error("Too many chores"));
    todoCommands(queryClient).moveToChores("post");
    offer().close();

    await vi.waitFor(() => expect(onScreen(queryClient)).toEqual([post, call]), { interval: 1 });
    expect(changeFailed).toHaveBeenCalledOnce();
  });

  it("goes before Clear done, whose Undo leaves it in Chores", async () => {
    const queryClient = appClient([post, { ...call, done: true }]);
    const { moveToChores, clearDone } = todoCommands(queryClient);
    moveToChores("post");
    clearDone();
    // Clear done's toast closes the move's
    offer(0).close();
    await settled();

    expect(offer().message).toBe("1 to-do cleared");
    expect(api.moveToChores).toHaveBeenCalledExactlyOnceWith("post");
    const [moved] = api.moveToChores.mock.invocationCallOrder;
    const [cleared] = api.clearDoneTodos.mock.invocationCallOrder;
    expect(moved).toBeLessThan(cleared ?? 0);

    offer().undo();
    await settled();
    expect(api.createTodo).toHaveBeenCalledOnce();
    expect(api.createTodo).toHaveBeenCalledWith(expect.objectContaining({ id: "call" }));
  });
});

describe("saving a to-do", () => {
  it("sends only the fields that changed", async () => {
    todoCommands(appClient()).save("call", {
      name: "Call the dentist",
      notes: "Ask about Friday",
      dueOn: null,
    });

    await vi.waitFor(
      () =>
        expect(api.updateTodo).toHaveBeenCalledExactlyOnceWith("call", {
          notes: "Ask about Friday",
        }),
      { interval: 1 },
    );
  });
});
