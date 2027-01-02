import { noop, useQuery } from "@tanstack/react-query";
import { createFileRoute, getRouteApi } from "@tanstack/react-router";

import { ChoreSheet } from "@/features/chores/components/ChoreSheet.tsx";
import { TodayPage, type OpenTask } from "@/features/today/components/TodayPage.tsx";
import { TodoSheet } from "@/features/todos/components/TodoSheet.tsx";
import { tripsQuery } from "@taskhold/core/features/away/away.queries.ts";
import { tripHeadline, tripWhen } from "@taskhold/core/features/away/away-text.ts";
import type { Chore } from "@taskhold/core/features/chores/chores.api.ts";
import {
  useChoreActions,
  useChores,
  usePendingCompletionIds,
} from "@taskhold/core/features/chores/chores.hooks.ts";
import { choresQuery } from "@taskhold/core/features/chores/chores.queries.ts";
import { mealsQuery } from "@taskhold/core/features/meals/meals.queries.ts";
import { weekOf } from "@taskhold/core/features/meals/meal-week.ts";
import { lunchesPlanned } from "@taskhold/core/features/meals/week-board.ts";
import { useListsWithItems } from "@taskhold/core/features/shopping/shopping.hooks.ts";
import { listsQuery } from "@taskhold/core/features/shopping/shopping.queries.ts";
import { tripsNow } from "@taskhold/core/features/shopping/trips-now.ts";
import { todayTasks } from "@taskhold/core/features/today/today-board.ts";
import { nowLines, whoIsOut } from "@taskhold/core/features/today/today-now.ts";
import { startersLeft } from "@taskhold/core/features/today/today-start.ts";
import type { Todo } from "@taskhold/core/features/todos/todos.api.ts";
import { usePendingTickIds, useTodos } from "@taskhold/core/features/todos/todos.hooks.ts";
import { todosQuery } from "@taskhold/core/features/todos/todos.queries.ts";
import { useTickingNow } from "@taskhold/core/lib/use-ticking-now.ts";

const householdRoute = getRouteApi("/_household");

export const Route = createFileRoute("/_household/today")({
  loader: ({ context: { queryClient } }) => {
    void queryClient.query(tripsQuery()).catch(noop);
    return Promise.all([
      queryClient.query({ ...choresQuery(), staleTime: "static" }),
      queryClient.query({ ...todosQuery(), staleTime: "static" }),
    ]);
  },
  component: TodayRoute,
});

function TodayRoute() {
  const { members } = householdRoute.useLoaderData();
  const { user } = householdRoute.useRouteContext();
  const clock = useTickingNow().toZonedDateTimeISO(Temporal.Now.timeZoneId());
  const today = clock.toPlainDate().toString();
  const time = clock.toPlainTime().toString({ smallestUnit: "minute" });
  const alone = members.length === 1;

  const chores = useChores();
  const choreActions = useChoreActions(user);
  const { todos, tick, untick } = useTodos();
  const unsyncedChores = usePendingCompletionIds();
  const unsyncedTodos = usePendingTickIds();
  const { data: lists = [] } = useQuery(listsQuery());
  const shopping = tripsNow(useListsWithItems(lists), user.id);
  const { data: meals } = useQuery(mealsQuery());
  const { data: away = [] } = useQuery(tripsQuery());
  const out = whoIsOut({ shopping, away }, today);

  const choreOf = (id: string) => chores.find((chore) => chore.id === id);
  const todoOf = (id: string) => todos.find((todo) => todo.id === id);

  function markDone(id: string, onUndo: () => void): boolean {
    const chore = choreOf(id);
    if (chore) choreActions.markDone(chore, today, onUndo);
    const todo = todoOf(id);
    return chore !== undefined || (todo !== undefined && tick(todo, today, onUndo));
  }

  function takeBack(id: string) {
    const chore = choreOf(id);
    if (chore?.lastCompletion) choreActions.undo(chore.id, chore.lastCompletion.id);
    const todo = todoOf(id);
    if (todo) untick(todo);
  }

  return (
    <TodayPage
      today={today}
      viewerName={members.find(({ id }) => id === user.id)?.name ?? user.name}
      people={members.map(({ id, name }) => ({ id, name, out: out.has(id) }))}
      tasks={todayTasks({ chores, todos }, { viewerId: user.id, today, alone })}
      unsynced={new Set([...unsyncedChores, ...unsyncedTodos])}
      now={nowLines({
        viewerId: user.id,
        alone,
        today,
        time,
        meals: meals?.meals ?? [],
        plannedMeals: meals?.plannedMeals ?? [],
        shopping,
        away: away.map((trip) => ({
          ...trip,
          headline: tripHeadline(trip, members, user.id, today),
          when: tripWhen(trip, today),
        })),
      })}
      lists={lists.map(({ id, name, openCount }) => ({ id, name, toGet: openCount }))}
      starters={startersLeft({
        lists: lists.length,
        chores: chores.length,
        people: members.length,
      })}
      lunches={meals && lunchesPlanned(weekOf(today), meals)}
      onTick={markDone}
      onUntick={takeBack}
      renderSheets={(open) => <Sheets open={open} chores={chores} todos={todos} today={today} />}
    />
  );
}

function Sheets({
  open: { openId, tick, letGo, close },
  chores,
  todos,
  today,
}: {
  open: OpenTask;
  chores: Chore[];
  todos: Todo[];
  today: string;
}) {
  const { members } = householdRoute.useLoaderData();
  const { user } = householdRoute.useRouteContext();
  const { undo } = useChoreActions(user);
  const { save, untick, skip, putOff, takeBack, remove, moveToChores } = useTodos();
  return (
    <>
      <ChoreSheet
        chore={chores.find(({ id }) => id === openId) ?? null}
        members={members}
        viewer={user}
        today={today}
        onComplete={({ id }) => tick(id)}
        onUndo={(choreId, entryId) => {
          letGo(choreId);
          undo(choreId, entryId);
        }}
        onClose={close}
      />
      <TodoSheet
        todo={todos.find(({ id }) => id === openId) ?? null}
        today={today}
        onSave={save}
        onDelete={() => openId && remove(openId)}
        onDone={(todo) => {
          if (!todo.done) {
            tick(todo.id);
            return;
          }
          letGo(todo.id);
          untick(todo);
        }}
        onSkip={(todo) => skip(todo, today)}
        onPutOff={(todo) => putOff(todo, today)}
        onTakeBack={({ id }) => takeBack(id)}
        onMove={({ id }, shareNotes) => moveToChores(id, { shareNotes })}
        onClose={close}
      />
    </>
  );
}
