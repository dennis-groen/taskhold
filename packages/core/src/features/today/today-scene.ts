import type { TodayTask } from "./today-board.ts";

export type TodayPicture = {
  washing: { id: string; yours: boolean; gone: boolean }[];
  post: { id: string; gone: boolean }[];
  flagUp: boolean;
  calm: boolean;
};

const MAX_WASHING = 4;
const MAX_POST = 3;

export function todayPicture(due: readonly TodayTask[]): TodayPicture {
  const chores = due.filter((task) => task.kind === "chore");
  const todos = due.filter((task) => task.kind === "todo");
  return {
    washing: chores.slice(0, MAX_WASHING).map(({ id, yours, done }) => ({ id, yours, gone: done })),
    post: todos.slice(0, MAX_POST).map(({ id, done }) => ({ id, gone: done })),
    flagUp: todos.some((todo) => todo.group === "overdue" && !todo.done),
    calm: due.every((task) => task.done),
  };
}
