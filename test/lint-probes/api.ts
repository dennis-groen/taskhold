import type { Probe } from "./probe.ts";

const API = "apps/api/src";

export const API_PROBES: Probe[] = [
  {
    file: `${API}/features/todos/todo-probe.ts`,
    line: `import { eq } from "drizzle-orm";`,
    expect: "Domain modules stay free of the database. Build queries in the feature's repo.",
  },
  {
    file: `${API}/features/todos/todo-probe.ts`,
    line: `import { todosRepo } from "./todos.repo.ts";`,
    expect: "Domain modules stay free of the database. Call repo functions from a service.",
  },
  {
    file: `${API}/features/todos/todo-probe.ts`,
    line: `import { todos } from "./todos.table.ts";`,
    expect: "Domain modules stay free of tables at runtime. Use schemas or type imports.",
  },
  {
    file: `${API}/features/todos/todo-probe.ts`,
    line: `import type { Todo } from "./todos.table.ts";`,
    expect: null,
  },
  {
    file: `${API}/features/todos/todo-probe.ts`,
    line: `import { todoRoutes } from "./todos.routes.ts";`,
    expect: "Domain modules can't depend on the HTTP layer.",
  },

  {
    file: `${API}/features/todos/todos.routes.ts`,
    line: `import { todosRepo } from "./todos.repo.ts";`,
    expect: "The HTTP layer calls services. Only repo files touch the database.",
  },
  {
    file: `${API}/features/todos/todos.routes.ts`,
    line: `import { choreRoutes } from "../chores/chores.routes.ts";`,
    expect: "Routers meet in app.ts. Call the other feature's service.",
  },

  {
    file: `${API}/features/todos/todos.service.ts`,
    line: `import { eq } from "drizzle-orm";`,
    expect: "Services hold business rules. Build queries in the feature's repo.",
  },
  {
    file: `${API}/features/todos/todos.service.ts`,
    line: `import { db } from "../../db/db.ts";`,
    expect:
      "Services query through the repo. Use transaction() to group repo calls, and pass noTransaction to one that stands alone.",
  },
  {
    file: `${API}/features/todos/todos.service.ts`,
    line: `import { todoRoutes } from "./todos.routes.ts";`,
    expect: "Services can't depend on the HTTP layer.",
  },
  {
    file: `${API}/features/todos/todos.service.ts`,
    line: `import { choresRepo } from "../chores/chores.repo.ts";`,
    expect: "Call the other feature's service, never its repo or routes.",
  },
  {
    file: `${API}/features/chores/chores.service.ts`,
    line: `import { transaction } from "../../db/db.ts";`,
    expect: "Write through householdWrites, which opens the transaction for you.",
  },
  {
    file: `${API}/features/chores/chores.service.ts`,
    line: `import { announce } from "../live/live-changes.ts";`,
    expect: "Call scope.changed() inside householdWrites; it announces on commit.",
  },
  {
    file: `${API}/features/chores/shown-chores.ts`,
    line: `import { eq } from "drizzle-orm";`,
    expect: "Build queries in the chores repo.",
  },
  {
    file: `${API}/features/chores/shown-chores.ts`,
    line: `import { db } from "../../db/db.ts";`,
    expect: "Reads run on the executor the caller passes.",
  },
  {
    file: `${API}/features/chores/shown-chores.ts`,
    line: `import { announce } from "../live/live-changes.ts";`,
    expect: "Reading chores changes nothing to announce.",
  },
  {
    file: `${API}/features/shopping/bought-items.ts`,
    line: `import { eq } from "drizzle-orm";`,
    expect: "Build queries in the shopping repo.",
  },
  {
    file: `${API}/features/shopping/bought-items.ts`,
    line: `import { shoppingPurchase } from "./shopping.table.ts";`,
    expect: "Build queries in the shopping repo.",
  },
  {
    file: `${API}/features/shopping/bought-items.ts`,
    line: `import { db } from "../../db/db.ts";`,
    expect: "Run on the executor or transaction the caller passes.",
  },
  {
    file: `${API}/features/shopping/bought-items.ts`,
    line: `import { announce } from "../live/live-changes.ts";`,
    expect: "The shopping service's scope.changed() announces what this writes.",
  },
  {
    file: `${API}/features/shopping/shopping.service.ts`,
    line: `import { findRunningTrip } from "./shopping-trips.repo.ts";`,
    expect: "Go through shopping-trips.ts, the only caller of the trips repo.",
  },
  {
    file: `${API}/features/shopping/shopping-trips.ts`,
    line: `import { findRunningTrip } from "./shopping-trips.repo.ts";`,
    expect: null,
  },

  {
    file: `${API}/features/todos/todos.repo.ts`,
    line: `import { todosService } from "./todos.service.ts";`,
    expect: "The repo is the bottom layer. It can't call services or routes.",
  },
  {
    file: `${API}/features/todos/todos.repo.ts`,
    line: `import { db } from "../../db/db.ts";`,
    expect:
      "Take a required executor: Executor and query on it. A default would let a forgotten tx run outside its transaction.",
  },
  {
    file: `${API}/features/todos/todos.repo.ts`,
    line: `import type { Executor } from "../../db/db.ts";`,
    expect: null,
  },
  {
    file: `${API}/features/demo/demo.repo.ts`,
    line: `import { todosRepo } from "../todos/todos.repo.ts";`,
    expect:
      "A repo queries its own feature's tables. Import the other feature's table, not its repo.",
  },
  {
    file: `${API}/features/todos/todos.schema.ts`,
    line: `import { todosRepo } from "./todos.repo.ts";`,
    expect:
      "Tables and schemas define shapes only; they can't import db, repos, services or routes.",
  },
  {
    file: `${API}/features/live/live-changes.ts`,
    line: `import { liveService } from "./live.service.ts";`,
    expect: "Feature infrastructure can't import routes, services or repos.",
  },
  {
    file: `${API}/lib/probe.ts`,
    line: `import { todosService } from "../features/todos/todos.service.ts";`,
    expect: "Shared code can't depend on a feature.",
  },
  {
    file: `${API}/lib/probe.ts`,
    line: `export const envVal = process.env.FOO;`,
    expect: "Read environment variables from apps/api/src/env.ts, which validates them at startup.",
  },
  {
    file: `${API}/lib/probe.ts`,
    line: `console.log("debug");`,
    expect: "Unexpected console statement",
  },

  {
    file: `${API}/features/chores/chore-schedule.ts`,
    line: `import { z } from "zod";`,
    expect:
      "The web app bundles this file (see exports in apps/api/package.json). Import types only, so no server code reaches the browser.",
  },
  {
    file: `${API}/features/chores/chore-schedule.ts`,
    line: `import type { Chore } from "./chores.schema.ts";`,
    expect: null,
  },
  {
    file: `${API}/features/chores/chore-moves.ts`,
    line: `import { markDone } from "../chores/chore-schedule.ts";`,
    expect: null,
  },
  {
    file: `${API}/features/chores/chore-moves.ts`,
    line: `import { readChore } from "./shown-chores.ts";`,
    expect:
      "The web app bundles this file (see exports in apps/api/package.json). Import types, or the schedule rules in ../chores/chore-schedule.ts, so no server code reaches the browser.",
  },
  {
    file: `${API}/features/chores/chore-moves.ts`,
    line: `import type { ShownChore } from "./shown-chores.ts";`,
    expect: null,
  },
  {
    file: `${API}/features/todos/todo-moves.ts`,
    line: `import { markDone } from "../chores/chore-schedule.ts";`,
    expect: null,
  },
  {
    file: `${API}/features/todos/todo-moves.ts`,
    line: `import { repeatOf } from "../chores/repeat-columns.ts";`,
    expect:
      "The web app bundles this file (see exports in apps/api/package.json). Import types, or the schedule rules in ../chores/chore-schedule.ts, so no server code reaches the browser.",
  },
  {
    file: `${API}/features/todos/todo-moves.ts`,
    line: `import type { Todo } from "./todos.schema.ts";`,
    expect: null,
  },
];
