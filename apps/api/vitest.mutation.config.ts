import { defineConfig } from "vitest/config";

import base from "./vitest.config.ts";

// The schedule rules' own tests, without the database: what `pnpm mutation` runs against each
// mutant of chore-schedule.ts, repeat-columns.ts, chore-moves.ts and todo-moves.ts (stryker.config.json). Same env as the main config, no global setup.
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
