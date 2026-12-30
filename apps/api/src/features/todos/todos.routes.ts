import { validate } from "../../lib/validation.ts";
import { protectedRouter } from "../auth/auth.middleware.ts";
import * as todosService from "./todos.service.ts";
import {
  createTodoBody,
  moveToChoresBody,
  moveTodoBody,
  todoParam,
  undoMoveBody,
  updateTodoBody,
} from "./todos.schema.ts";

export const todoRoutes = protectedRouter()
  .get("/", async (c) => {
    const todos = await todosService.getTodos(c.get("user").id);
    return c.json({ todos }, 200);
  })
  .post("/", validate("json", createTodoBody), async (c) => {
    const todo = await todosService.createTodo(c.get("user").id, c.req.valid("json"));
    return c.json({ todo }, 201);
  })
  .post("/clear-done", async (c) => {
    const removed = await todosService.clearDoneTodos(c.get("user").id);
    return c.json({ removed }, 200);
  })
  .patch("/:todoId", validate("param", todoParam), validate("json", updateTodoBody), async (c) => {
    const { todoId } = c.req.valid("param");
    const todo = await todosService.updateTodo(c.get("user").id, todoId, c.req.valid("json"));
    return c.json({ todo }, 200);
  })
  .delete("/:todoId", validate("param", todoParam), async (c) => {
    const { todoId } = c.req.valid("param");
    await todosService.deleteTodo(c.get("user").id, todoId);
    return c.body(null, 204);
  })
  .post(
    "/:todoId/complete",
    validate("param", todoParam),
    validate("json", moveTodoBody),
    async (c) => {
      const { todoId } = c.req.valid("param");
      const { today } = c.req.valid("json");
      const todo = await todosService.completeTodo(c.get("user").id, todoId, today);
      return c.json({ todo }, 200);
    },
  )
  .post(
    "/:todoId/skip",
    validate("param", todoParam),
    validate("json", moveTodoBody),
    async (c) => {
      const { todoId } = c.req.valid("param");
      const { today } = c.req.valid("json");
      const todo = await todosService.skipTodo(c.get("user").id, todoId, today);
      return c.json({ todo }, 200);
    },
  )
  .post(
    "/:todoId/undo",
    validate("param", todoParam),
    validate("json", undoMoveBody),
    async (c) => {
      const { todoId } = c.req.valid("param");
      const todo = await todosService.undoLastMove(c.get("user").id, todoId, c.req.valid("json"));
      return c.json({ todo }, 200);
    },
  )
  .post(
    "/:todoId/move-to-chores",
    validate("param", todoParam),
    validate("json", moveToChoresBody),
    async (c) => {
      const { todoId } = c.req.valid("param");
      const chore = await todosService.moveToChores(c.get("user").id, todoId, c.req.valid("json"));
      return c.json({ chore }, 201);
    },
  );
