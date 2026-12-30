import { defineConfig } from "vitest/config";

import base from "./vitest.config.ts";

export default defineConfig({
  test: {
    include: [
      "src/features/chores/{chore-schedule,repeat-columns,chore-moves}*.test.ts",
      "src/features/todos/todo-moves.test.ts",
    ],
    env: base.test?.env,
    provide: base.test?.provide,
  },
});
