// What each thing a person does to their to-dos sends and says. What the changes do to the list
// is todos.changes.test.ts's.
import { onlineManager, QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { changeFailed, offerUndo } from "@/lib/feedback.ts";
import { registerChanges } from "@/lib/offline-changes.ts";

import type { Todo } from "./todos.api.ts";
import { todoChanges } from "./todos.changes.ts";
import { leavingTodos, todoCommands } from "./todo-commands.ts";
import { todosQuery } from "./todos.queries.ts";

const api = vi.hoisted(() => ({
  createTodo: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  updateTodo: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  deleteTodo: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  clearDoneTodos: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  moveToChores: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  completeTodo: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  skipTodo: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  undoTodoMove: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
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
  repeat: null,
  lastDoneOn: null,
  lastMove: null,
  createdAt: "2026-11-08T10:00:00Z",
};
/** Every first Monday, due on Monday 7 December 2026 */
const rent: Todo = {
  ...post,
  id: "rent",
  name: "Send the rent",
  dueOn: "2026-12-07",
  done: false,
  doneAt: null,
  repeat: { kind: "fixed", unit: "month", every: 1, week: 1, weekday: 1, anchor: "2026-12-07" },
};
const DAY = "2026-12-07";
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
  leavingTodos.onScreen(queryClient, queryClient.getQueryData(todosQuery().queryKey) ?? []);
const idsOnScreen = (queryClient: QueryClient) => onScreen(queryClient).map((todo) => todo.id);

/** An Undo toast that was offered: Undo, and closing without it (timed out, swiped or replaced) */
function offer(index = -1) {
  const offered = vi.mocked(offerUndo).mock.calls.at(index);
  if (!offered) throw new Error("No Undo was offered");
  const [message, undo, options] = offered;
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
      message: "Moved to Chores",
      detail: "Everyone sees it once this closes. Its notes are deleted then.",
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
    todoCommands(appClient()).save(call, {
      name: "Call the dentist",
      notes: "Ask about Friday",
      dueOn: null,
      repeat: null,
    });

    await vi.waitFor(
      () =>
        expect(api.updateTodo).toHaveBeenCalledExactlyOnceWith("call", {
          notes: "Ask about Friday",
        }),
      { interval: 1 },
    );
  });

  it("sends a set-days rule again when its date moves, so the rhythm starts there", async () => {
    const { name, notes, repeat } = rent;
    todoCommands(appClient([rent])).save(rent, { name, notes, repeat, dueOn: "2027-01-04" });

    await vi.waitFor(
      () =>
        expect(api.updateTodo).toHaveBeenCalledExactlyOnceWith("rent", {
          dueOn: "2027-01-04",
          repeat,
        }),
      { interval: 1 },
    );
  });
});

describe("saving a to-do that was ticked on another device meanwhile", () => {
  it("sends the new name and leaves the date the tick moved it to", async () => {
    const ticked = { ...rent, dueOn: "2027-01-04", lastDoneOn: DAY };
    const { notes, repeat, dueOn } = rent;
    todoCommands(appClient([ticked])).save(rent, { name: "Pay the rent", notes, repeat, dueOn });
    await settled();
    expect(api.updateTodo).toHaveBeenCalledExactlyOnceWith("rent", { name: "Pay the rent" });
  });
});

describe("saving a to-do's rule", () => {
  it("sends a set-days rule with the date it was picked with, which a tick may have moved", async () => {
    const { name, notes, dueOn } = rent;
    const repeat = { kind: "fixed", unit: "month", every: 2, week: 1, weekday: 1 } as const;
    todoCommands(appClient([rent])).save(rent, { name, notes, dueOn, repeat });
    await settled();
    expect(api.updateTodo).toHaveBeenCalledExactlyOnceWith("rent", { repeat, dueOn });
  });

  it("sends any other rule alone, so a tick on another device keeps its date", async () => {
    const { name, notes, dueOn } = rent;
    const repeat = { kind: "rolling", every: 2, unit: "week" } as const;
    todoCommands(appClient([rent])).save(rent, { name, notes, dueOn, repeat });
    await settled();
    expect(api.updateTodo).toHaveBeenCalledExactlyOnceWith("rent", { repeat });
  });

  it("sends a one-off's first rule with the date it needs", async () => {
    const dated = { ...call, dueOn: DAY };
    const { name, notes } = dated;
    const repeat = { kind: "rolling", every: 3, unit: "day" } as const;
    todoCommands(appClient([dated])).save(dated, { name, notes, dueOn: DAY, repeat });
    await settled();
    expect(api.updateTodo).toHaveBeenCalledExactlyOnceWith("call", { repeat, dueOn: DAY });
  });

  it("sends none for a to-do saved on the device before they repeated", async () => {
    const older = structuredClone(call);
    Reflect.deleteProperty(older, "repeat");
    const { notes, dueOn } = call;
    todoCommands(appClient([older])).save(older, { name: "Dentist", notes, dueOn, repeat: null });
    await settled();
    expect(api.updateTodo).toHaveBeenCalledExactlyOnceWith("call", { name: "Dentist" });
  });
});

describe("ticking a one-off to-do", () => {
  it("marks it done, and unticking opens it again", async () => {
    const { tick, untick } = todoCommands(appClient());
    expect(tick(call, DAY)).toBe(true);
    untick(call);
    await settled();
    expect(api.updateTodo.mock.calls).toEqual([
      ["call", { done: true }],
      ["call", { done: false }],
    ]);
  });
});

describe("a repeating to-do", () => {
  it("is ticked off for today, says when it's next due, and can be taken back", async () => {
    const queryClient = appClient([rent]);
    const onUndo = vi.fn<() => void>();
    expect(todoCommands(queryClient).tick(rent, DAY, onUndo)).toBe(true);
    await settled();

    expect(onScreen(queryClient)).toMatchObject([{ dueOn: "2027-01-04" }]);
    expect(api.completeTodo).toHaveBeenCalledExactlyOnceWith("rent", DAY);
    expect(offer()).toMatchObject({
      message: "Send the rent is done",
      detail: "Next due Mon 4 Jan",
    });
    offer().undo();
    await settled();
    expect(api.undoTodoMove).toHaveBeenCalledExactlyOnceWith("rent", { on: DAY, skipped: false });
    expect(onUndo).toHaveBeenCalledOnce();
  });

  it("sends nothing for a second tick on the same day", async () => {
    const queryClient = appClient([rent]);
    const { tick } = todoCommands(queryClient);
    expect(tick(rent, DAY)).toBe(true);
    const [ticked = rent] = onScreen(queryClient);
    expect(tick(ticked, DAY)).toBe(false);
    await settled();
    expect(api.completeTodo).toHaveBeenCalledOnce();
  });

  it("is skipped to its next time", async () => {
    todoCommands(appClient([rent])).skip(rent, DAY);
    await settled();
    expect(api.skipTodo).toHaveBeenCalledExactlyOnceWith("rent", DAY);
    expect(offer()).toMatchObject({ message: "Send the rent skipped" });
  });
});

describe("putting a to-do off", () => {
  it("moves a late one-off to tomorrow, and Undo gives it its old date", async () => {
    const late = { ...call, doneAt: null, dueOn: "2026-12-01" };
    todoCommands(appClient([late])).putOff(late, DAY);
    await settled();
    expect(api.updateTodo).toHaveBeenLastCalledWith("call", {
      dueOn: "2026-12-08",
      ifDueOn: "2026-12-01",
    });
    expect(offer().message).toBe("Call the dentist moved to tomorrow");

    offer().undo();
    await settled();
    expect(api.updateTodo).toHaveBeenLastCalledWith("call", {
      dueOn: "2026-12-01",
      ifDueOn: "2026-12-08",
    });
  });

  it("does nothing to one that isn't due yet", async () => {
    const later = { ...call, doneAt: null, dueOn: "2026-12-20" };
    todoCommands(appClient([later])).putOff(later, DAY);
    await settled();
    expect(offerUndo).not.toHaveBeenCalled();
  });
});

describe("deleting a to-do", () => {
  it("waits out its Undo, which leaves it as it was, rhythm and all", async () => {
    const queryClient = appClient([rent, call]);
    todoCommands(queryClient).remove("rent");
    await settled();
    expect(idsOnScreen(queryClient)).toEqual(["call"]);
    expect(api.deleteTodo).not.toHaveBeenCalled();

    offer().undo();
    offer().close();
    await settled();
    expect(onScreen(queryClient)).toEqual([rent, call]);
    expect(api.deleteTodo).not.toHaveBeenCalled();
  });

  it("deletes it once the toast closes", async () => {
    todoCommands(appClient([rent])).remove("rent");
    offer().close();
    await settled();
    expect(api.deleteTodo).toHaveBeenCalledExactlyOnceWith("rent");
  });
});
