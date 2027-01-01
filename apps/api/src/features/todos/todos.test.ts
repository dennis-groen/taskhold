import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { app } from "../../app.ts";
import { db } from "../../db/db.ts";
import {
  errorCode,
  householdWith,
  json,
  signUp,
  utcToday,
  type TestUser,
} from "../../../test/harness.ts";
import type { z } from "zod";
import type { repeatInputSchema } from "../chores/chores.schema.ts";
import { todo as todoTable } from "./todos.table.ts";

async function todoOf(
  person: TestUser,
  todo: {
    name?: string;
    notes?: string | null;
    dueOn?: string | null;
    repeat?: z.input<typeof repeatInputSchema>;
  } = {},
) {
  const created = await person.api.todos.$post({
    json: { ...todo, name: todo.name ?? "Call the dentist" },
  });
  return (await json(created, 201)).todo;
}

describe("private to-dos", () => {
  it("can be deleted by the person they belong to, and again when the answer got lost", async () => {
    const owner = await signUp();
    const todo = await todoOf(owner);

    const deleted = await owner.api.todos[":todoId"].$delete({ param: { todoId: todo.id } });
    expect(deleted.status).toBe(204);
    const again = await owner.api.todos[":todoId"].$delete({ param: { todoId: todo.id } });
    expect(again.status).toBe(204);
    expect((await json(await owner.api.todos.$get(), 200)).todos).toEqual([]);
  });

  it("are invisible to everyone else, including the rest of the household", async () => {
    const owner = await signUp();
    const housemate = await signUp();
    await householdWith(owner, housemate);
    const todo = await todoOf(owner, { notes: "Ask about the crown" });

    const todos = housemate.api.todos[":todoId"];
    const param = { todoId: todo.id };
    for (const attempt of await Promise.all([
      todos.$patch({ param, json: { done: true } }),
      todos["move-to-chores"].$post({ param, json: {} }),
      todos.complete.$post({ param, json: { today: utcToday().toString() } }),
      todos.skip.$post({ param, json: { today: utcToday().toString() } }),
      todos.undo.$post({ param, json: { on: utcToday().toString(), skipped: false } }),
    ])) {
      expect(await errorCode(attempt, 404)).toBe("TODO_NOT_FOUND");
    }
    expect((await todos.$delete({ param })).status).toBe(204);
    expect((await json(await housemate.api.todos.$get(), 200)).todos).toEqual([]);
    await json(await housemate.api.todos["clear-done"].$post(), 200);

    const { todos: mine } = await json(await owner.api.todos.$get(), 200);
    expect(mine).toEqual([
      expect.objectContaining({ id: todo.id, notes: "Ask about the crown", done: false }),
    ]);
  });

  it("can't take over someone else's to-do by reusing its id", async () => {
    const owner = await signUp();
    const other = await signUp();
    const id = randomUUID();
    await json(await owner.api.todos.$post({ json: { id, name: "Mine" } }), 201);

    const reuse = await other.api.todos.$post({ json: { id, name: "Overwritten" } });
    expect(await errorCode(reuse, 409)).toBe("TODO_ID_TAKEN");
    const { todos } = await json(await owner.api.todos.$get(), 200);
    expect(todos.map((todo) => todo.name)).toEqual(["Mine"]);
  });

  it("work without a household, and stay with the person when they leave one", async () => {
    const owner = await signUp();
    const member = await signUp();
    await todoOf(member, { name: "Before joining" });
    await householdWith(owner, member);
    await todoOf(member, { name: "While in a household" });

    await json(await member.api.households.current.leave.$post(), 200);
    const { todos } = await json(await member.api.todos.$get(), 200);
    expect(todos.map((todo) => todo.name).toSorted()).toEqual([
      "Before joining",
      "While in a household",
    ]);
  });

  it("are marked done and undone, and done ones can be cleared", async () => {
    const owner = await signUp();
    const done = await todoOf(owner, { name: "Done" });
    await todoOf(owner, { name: "Open" });
    const todos = owner.api.todos[":todoId"];

    const { todo: marked } = await json(
      await todos.$patch({ param: { todoId: done.id }, json: { done: true } }),
      200,
    );
    expect(marked.done).toBe(true);
    expect(marked.doneAt).not.toBeNull();
    const { todo: unmarked } = await json(
      await todos.$patch({ param: { todoId: done.id }, json: { done: false } }),
      200,
    );
    expect(unmarked).toMatchObject({ done: false, doneAt: null });

    await json(await todos.$patch({ param: { todoId: done.id }, json: { done: true } }), 200);
    expect(await json(await owner.api.todos["clear-done"].$post(), 200)).toEqual({ removed: 1 });
    expect((await json(await owner.api.todos.$get(), 200)).todos.map((todo) => todo.name)).toEqual([
      "Open",
    ]);
  });
});

describe("repeating to-dos", () => {
  const today = utcToday();
  const EVERY_3_DAYS = { kind: "rolling", every: 3, unit: "day" } as const;
  const in3Days = today.add({ days: 3 }).toString();
  const on = { json: { today: today.toString() } };
  const undoOn = { json: { on: today.toString(), skipped: false } };
  const routesOf = (person: TestUser, todoId: string) => {
    const todos = person.api.todos[":todoId"];
    const param = { todoId };
    return {
      complete: async () => (await json(await todos.complete.$post({ param, ...on }), 200)).todo,
      skip: async () => (await json(await todos.skip.$post({ param, ...on }), 200)).todo,
      undo: async () => (await json(await todos.undo.$post({ param, ...undoOn }), 200)).todo,
      edit: async (changes: Parameters<typeof todos.$patch>[0]["json"]) =>
        (await json(await todos.$patch({ param, json: changes }), 200)).todo,
    };
  };
  const plants = async () => {
    const owner = await signUp();
    const todo = await todoOf(owner, {
      name: "Water my plants",
      repeat: EVERY_3_DAYS,
      dueOn: today.toString(),
    });
    return { owner, todo, ...routesOf(owner, todo.id) };
  };

  it("move on to the next time when ticked, never done, and count a double tap once", async () => {
    const { owner, todo, complete } = await plants();
    const [first, second] = await Promise.all([complete(), complete()]);
    for (const ticked of [first, second]) {
      expect(ticked).toMatchObject({
        done: false,
        doneAt: null,
        dueOn: in3Days,
        lastDoneOn: today.toString(),
        lastMove: { on: today.toString(), skipped: false, dueOn: todo.dueOn, lastDoneOn: null },
      });
    }
    expect(await json(await owner.api.todos["clear-done"].$post(), 200)).toEqual({ removed: 0 });
  });

  it("come back exactly as they were when the tick is undone, and there's no second undo", async () => {
    const { owner, todo, complete, undo } = await plants();
    await complete();
    expect(await undo()).toEqual(todo);
    const again = await owner.api.todos[":todoId"].undo.$post({
      param: { todoId: todo.id },
      ...undoOn,
    });
    expect(await errorCode(again, 409)).toBe("NOTHING_TO_UNDO");
  });

  it("leave a tick or skip that waited offline out once a later one got there first", async () => {
    const { owner, todo, complete } = await plants();
    const ticked = await complete();
    const late = { json: { today: today.subtract({ days: 1 }).toString() } };
    const { complete: tick, skip } = owner.api.todos[":todoId"];
    const param = { todoId: todo.id };
    expect((await json(await tick.$post({ param, ...late }), 200)).todo).toEqual(ticked);
    expect((await json(await skip.$post({ param, ...late }), 200)).todo).toEqual(ticked);
  });

  it("keep a later tick when an earlier one's Undo or a put-off that waited offline arrives", async () => {
    const { owner, todo, complete, edit } = await plants();
    const ticked = await complete();
    const yesterday = today.subtract({ days: 1 }).toString();
    for (const other of [
      { on: yesterday, skipped: false },
      { on: today.toString(), skipped: true },
    ]) {
      const undone = await owner.api.todos[":todoId"].undo.$post({
        param: { todoId: todo.id },
        json: other,
      });
      expect((await json(undone, 200)).todo).toEqual(ticked);
    }
    const tomorrow = today.add({ days: 1 }).toString();
    expect(await edit({ dueOn: tomorrow, ifDueOn: today.toString() })).toEqual(ticked);
  });

  it("stay ticked when the Undo of a put-off arrives, though the tick led to the same date", async () => {
    const { complete, edit } = await plants();
    const { dueOn } = await complete();
    const undoPutOff = { dueOn: today.toString(), ifDueOn: in3Days };
    expect((await edit(undoPutOff)).dueOn).toBe(dueOn);
    await edit({ dueOn: today.add({ days: 4 }).toString(), ifDueOn: in3Days });
    const back = { dueOn: in3Days, ifDueOn: today.add({ days: 4 }).toString() };
    expect((await edit(back)).dueOn).toBe(in3Days);
  });

  it("can be ticked again once their date is set back to the day of a tick, still last done then", async () => {
    const { complete, edit } = await plants();
    await complete();
    expect(await edit({ dueOn: today.toString() })).toMatchObject({
      dueOn: today.toString(),
      lastDoneOn: today.toString(),
      lastMove: null,
    });
    expect((await complete()).dueOn).toBe(in3Days);
  });

  it("count an older app's tick once, also where it's a day later than in UTC", async () => {
    const { owner, todo, edit } = await plants();
    const { complete } = owner.api.todos[":todoId"];
    const tomorrow = { today: today.add({ days: 1 }).toString() };
    const param = { todoId: todo.id };
    const ticked = (await json(await complete.$post({ param, json: tomorrow }), 200)).todo;
    expect(await edit({ done: true })).toEqual(ticked);
    await edit({ dueOn: tomorrow.today });
    expect((await edit({ done: true })).dueOn).toBe(in3Days);
  });

  it("can't be undone to a date from before their rule changed", async () => {
    const { owner, todo, complete, edit } = await plants();
    await complete();
    expect(await edit({ repeat: { ...EVERY_3_DAYS, every: 5 } })).toMatchObject({
      dueOn: in3Days,
      lastDoneOn: today.toString(),
      lastMove: null,
    });
    const undo = await owner.api.todos[":todoId"].undo.$post({
      param: { todoId: todo.id },
      ...undoOn,
    });
    expect(await errorCode(undo, 409)).toBe("NOTHING_TO_UNDO");
  });

  it("move on without counting as done when skipped", async () => {
    const { complete, skip } = await plants();
    await complete();
    expect(await skip()).toMatchObject({
      dueOn: today.add({ days: 6 }).toString(),
      lastDoneOn: today.toString(),
      lastMove: { skipped: true, dueOn: in3Days },
    });
  });

  it("keep their rhythm when put off, and only one that repeats can be skipped", async () => {
    const owner = await signUp();
    const weekly = { kind: "fixed", unit: "week", every: 2, days: [today.dayOfWeek] } as const;
    const todo = await todoOf(owner, {
      repeat: { ...weekly, days: [...weekly.days] },
      dueOn: today.toString(),
    });
    const routes = routesOf(owner, todo.id);
    const putOff = await routes.edit({ dueOn: today.add({ days: 1 }).toString() });
    expect(putOff.repeat).toMatchObject({ ...weekly, anchor: today.toString() });
    expect((await routes.complete()).dueOn).toBe(today.add({ weeks: 2 }).toString());

    const once = await todoOf(owner);
    const skipped = owner.api.todos[":todoId"].skip.$post({ param: { todoId: once.id }, ...on });
    expect(await errorCode(await skipped, 400)).toBe("TODO_NOT_REPEATING");
  });

  it("need a due date, on one of their days", async () => {
    const owner = await signUp();
    const create = (dueOn: string | null, repeat: z.input<typeof repeatInputSchema>) =>
      owner.api.todos.$post({ json: { name: "Rent", dueOn, repeat } });
    expect(await errorCode(await create(null, EVERY_3_DAYS), 400)).toBe("DUE_DATE_REQUIRED");
    const tomorrow = today.add({ days: 1 }).dayOfWeek;
    const offItsDays = create(today.toString(), {
      kind: "fixed",
      unit: "month",
      every: 1,
      week: 1,
      weekday: tomorrow,
    });
    expect(await errorCode(await offItsDays, 400)).toBe("NOT_A_FIXED_DAY");

    const { edit, owner: other, todo } = await plants();
    const undated = other.api.todos[":todoId"].$patch({
      param: { todoId: todo.id },
      json: { dueOn: null },
    });
    expect(await errorCode(await undated, 400)).toBe("DUE_DATE_REQUIRED");
    expect((await edit({ name: "Plants" })).repeat).toEqual(EVERY_3_DAYS);
  });

  it("stay open on their due date when made one-off, forgetting when they were last done", async () => {
    const { complete, edit } = await plants();
    await complete();
    expect(await edit({ repeat: null })).toMatchObject({
      repeat: null,
      done: false,
      dueOn: in3Days,
      lastDoneOn: null,
      lastMove: null,
    });
  });

  it("are open again when a done one-off is made to repeat", async () => {
    const owner = await signUp();
    const { edit } = routesOf(owner, (await todoOf(owner)).id);
    expect((await edit({ done: true })).done).toBe(true);
    const repeating = await edit({ repeat: EVERY_3_DAYS, dueOn: today.toString() });
    expect(repeating).toMatchObject({ done: false, doneAt: null, repeat: EVERY_3_DAYS });
  });

  it("move on when an app from before they existed ticks one, and back when it unticks it", async () => {
    const { todo, edit } = await plants();
    const ticked = await edit({ done: true });
    expect(ticked).toMatchObject({ done: false, dueOn: in3Days, lastDoneOn: today.toString() });
    expect(await edit({ done: true })).toEqual(ticked);
    expect((await edit({ name: "Plants" })).repeat).toEqual(EVERY_3_DAYS);
    expect(await edit({ name: todo.name, done: false })).toEqual(todo);
    expect(await edit({ done: false })).toEqual(todo);
  });

  it("refuses a day that can't be today", async () => {
    const { owner, todo } = await plants();
    const next = { today: today.add({ days: 3 }).toString() };
    const todos = owner.api.todos[":todoId"];
    for (const route of [todos.complete, todos.skip]) {
      const refused = await route.$post({ param: { todoId: todo.id }, json: next });
      expect(await errorCode(refused, 400)).toBe("INVALID_TODAY");
    }
  });
});

describe("moving a to-do to the household's chores", () => {
  it("keeps how it repeats and its rhythm, also while it's put off", async () => {
    const owner = await signUp();
    await householdWith(owner);
    const today = utcToday();
    const repeat = { kind: "fixed", unit: "week", every: 2, days: [today.dayOfWeek] } as const;
    const todo = await todoOf(owner, {
      name: "Bins",
      repeat: { ...repeat, days: [...repeat.days] },
      dueOn: today.toString(),
    });
    const param = { todoId: todo.id };
    const tomorrow = today.add({ days: 1 }).toString();
    await json(await owner.api.todos[":todoId"].$patch({ param, json: { dueOn: tomorrow } }), 200);
    const moved = await owner.api.todos[":todoId"]["move-to-chores"].$post({ param, json: {} });
    expect((await json(moved, 201)).chore).toMatchObject({
      dueOn: tomorrow,
      repeatRule: { ...repeat, anchor: today.toString() },
    });
  });

  it("shares the notes only when the person asks for it", async () => {
    const owner = await signUp();
    const housemate = await signUp();
    await householdWith(owner, housemate);
    const move = async (name: string, share: boolean) => {
      const todo = await todoOf(owner, { name, notes: `About ${name}` });
      const moved = await owner.api.todos[":todoId"]["move-to-chores"].$post({
        param: { todoId: todo.id },
        json: share ? { sharedNotes: `About ${name}` } : {},
      });
      await json(moved, 201);
    };
    await move("Gutters", true);
    await move("Present", false);

    const { chores } = await json(await housemate.api.chores.$get(), 200);
    expect(chores.map(({ name, notes }) => ({ name, notes }))).toEqual([
      { name: "Gutters", notes: "About Gutters" },
      { name: "Present", notes: null },
    ]);
  });

  it("shares nothing and keeps the to-do when its notes changed after the person agreed to share them", async () => {
    const owner = await signUp();
    const housemate = await signUp();
    await householdWith(owner, housemate);
    const todo = await todoOf(owner, { name: "Gutters", notes: "Ladder is in the shed" });
    const param = { todoId: todo.id };
    await json(
      await owner.api.todos[":todoId"].$patch({ param, json: { notes: "Costs 400, don't tell" } }),
      200,
    );

    const late = await owner.api.todos[":todoId"]["move-to-chores"].$post({
      param,
      json: { sharedNotes: "Ladder is in the shed" },
    });
    expect(late.status).toBe(409);
    expect((await json(await housemate.api.chores.$get(), 200)).chores).toEqual([]);
    expect((await json(await owner.api.todos.$get(), 200)).todos).toEqual([
      expect.objectContaining({ id: todo.id, notes: "Costs 400, don't tell" }),
    ]);
  });

  it("makes a one-off chore with the name and due date, and drops the private notes when an app from before sharing them moves it", async () => {
    const owner = await signUp();
    const housemate = await signUp();
    await householdWith(owner, housemate);
    const todo = await todoOf(owner, {
      name: "Book flights",
      notes: "Private detail",
      dueOn: "2026-12-01",
    });

    const moved = await app.request(`/api/todos/${todo.id}/move-to-chores`, {
      method: "POST",
      headers: { cookie: owner.cookie, origin: "http://localhost:5173" },
    });
    expect(moved.status).toBe(201);
    const { chores } = await json(await housemate.api.chores.$get(), 200);
    expect(chores).toHaveLength(1);
    const [chore] = chores;
    expect(chore).toMatchObject({
      name: "Book flights",
      dueOn: "2026-12-01",
      repeat: null,
      assignee: null,
    });
    expect(JSON.stringify(chore)).not.toContain("Private detail");

    expect((await json(await owner.api.todos.$get(), 200)).todos).toEqual([]);
    const again = await owner.api.todos[":todoId"]["move-to-chores"].$post({
      param: { todoId: todo.id },
      json: {},
    });
    expect(await errorCode(again, 404)).toBe("TODO_NOT_FOUND");
  });

  it("keeps the to-do when there's no household to move it to", async () => {
    const loner = await signUp();
    const todo = await todoOf(loner);

    const moved = await loner.api.todos[":todoId"]["move-to-chores"].$post({
      param: { todoId: todo.id },
      json: {},
    });
    expect(await errorCode(moved, 404)).toBe("NOT_IN_HOUSEHOLD");
    expect((await json(await loner.api.todos.$get(), 200)).todos).toHaveLength(1);
  });
});

describe("limits", () => {
  it("stop a person at 500 to-dos, but still accept a retry of an add that got in", async () => {
    const owner = await signUp();
    const last = randomUUID();
    await db
      .insert(todoTable)
      .values(Array.from({ length: 499 }, (_, n) => ({ userId: owner.id, name: `To-do ${n}` })));
    await json(await owner.api.todos.$post({ json: { id: last, name: "The 500th" } }), 201);

    expect(await errorCode(await owner.api.todos.$post({ json: { name: "Too many" } }), 409)).toBe(
      "TODO_LIMIT_REACHED",
    );
    await json(await owner.api.todos.$post({ json: { id: last, name: "The 500th" } }), 201);
  });

  it("stop a person at 500 to-dos when several are added at the same moment", async () => {
    const owner = await signUp();
    await db
      .insert(todoTable)
      .values(Array.from({ length: 499 }, (_, n) => ({ userId: owner.id, name: `To-do ${n}` })));

    const added = await Promise.all(
      Array.from({ length: 10 }, () => owner.api.todos.$post({ json: { name: "One more" } })),
    );

    expect(added.filter(({ status }) => status === 201)).toHaveLength(1);
    expect((await json(await owner.api.todos.$get(), 200)).todos).toHaveLength(500);
  });
});
