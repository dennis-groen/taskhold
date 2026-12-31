import { api, parseResponse, pathParam, type InferResponseType } from "../../lib/api.ts";
import type { RepeatInput } from "../../lib/repeat-rules.ts";

const todos: typeof api.todos = api.todos;

export type Todo = InferResponseType<typeof todos.$get, 200>["todos"][number];

export type TodoInput = {
  name: string;
  notes: string | null;
  dueOn: string | null;
  repeat: RepeatInput | null;
};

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
  changes: Partial<TodoInput> & { done?: boolean; ifDueOn?: string },
): Promise<Todo> {
  return (
    await parseResponse(
      todos[":todoId"].$patch({ param: { todoId: pathParam(todoId) }, json: changes }),
    )
  ).todo;
}

export async function completeTodo(todoId: string, today: string): Promise<Todo> {
  const param = { todoId: pathParam(todoId) };
  return (await parseResponse(todos[":todoId"].complete.$post({ param, json: { today } }))).todo;
}

export async function skipTodo(todoId: string, today: string): Promise<Todo> {
  const param = { todoId: pathParam(todoId) };
  return (await parseResponse(todos[":todoId"].skip.$post({ param, json: { today } }))).todo;
}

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

export async function clearDoneTodos(): Promise<number> {
  return (await parseResponse(todos["clear-done"].$post())).removed;
}

export async function moveToChores(
  todoId: string,
  options: { sharedNotes?: string } = {},
): Promise<void> {
  await parseResponse(
    todos[":todoId"]["move-to-chores"].$post({
      param: { todoId: pathParam(todoId) },
      json: options,
    }),
  );
}
