import { api, parseResponse, pathParam, type InferResponseType } from "@/lib/api.ts";
import type { RepeatInput } from "@/lib/repeat-rules.ts";

const todos = api.todos;

export type Todo = InferResponseType<typeof todos.$get, 200>["todos"][number];

export type TodoInput = {
  name: string;
  notes: string | null;
  dueOn: string | null;
  repeat: RepeatInput | null;
};

/** A new to-do, or one put back. An add saved by an app from before to-dos repeated has no rule. */
export type NewTodo = Omit<TodoInput, "repeat"> &
  Partial<Pick<TodoInput, "repeat">> & { id: string };

export async function fetchTodos(): Promise<Todo[]> {
  return (await parseResponse(todos.$get())).todos;
}

export async function createTodo(input: NewTodo): Promise<Todo> {
  return (await parseResponse(todos.$post({ json: input }))).todo;
}

export async function updateTodo(
  todoId: string,
  /** With `ifDueOn`, only while that's its due date */
  changes: Partial<TodoInput> & { done?: boolean; ifDueOn?: string },
): Promise<Todo> {
  return (
    await parseResponse(
      todos[":todoId"].$patch({ param: { todoId: pathParam(todoId) }, json: changes }),
    )
  ).todo;
}

/** Ticks a repeating to-do off today, `today` being the date on this device */
export async function completeTodo(todoId: string, today: string): Promise<Todo> {
  const param = { todoId: pathParam(todoId) };
  return (await parseResponse(todos[":todoId"].complete.$post({ param, json: { today } }))).todo;
}

/** Skips a repeating to-do this time: it's due on its next one, without counting as done */
export async function skipTodo(todoId: string, today: string): Promise<Todo> {
  const param = { todoId: pathParam(todoId) };
  return (await parseResponse(todos[":todoId"].skip.$post({ param, json: { today } }))).todo;
}

/** Takes back a repeating to-do's latest tick or skip, while `move` is still the latest */
export async function undoTodoMove(
  todoId: string,
  move: { on: string; skipped: boolean },
): Promise<Todo> {
  const param = { todoId: pathParam(todoId) };
  return (await parseResponse(todos[":todoId"].undo.$post({ param, json: move }))).todo;
}

export async function deleteTodo(todoId: string): Promise<void> {
  await parseResponse(todos[":todoId"].$delete({ param: { todoId: pathParam(todoId) } }));
}

/** Removes every done to-do */
export async function clearDoneTodos(): Promise<number> {
  return (await parseResponse(todos["clear-done"].$post())).removed;
}

/** Turns the to-do into a household chore, repeating as it did, and removes it from the list */
export async function moveToChores(todoId: string): Promise<void> {
  await parseResponse(
    todos[":todoId"]["move-to-chores"].$post({ param: { todoId: pathParam(todoId) } }),
  );
}
