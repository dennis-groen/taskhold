import { useState } from "react";

import { CheckCircleIcon, LockIcon, NotePencilIcon } from "@/components/icons.ts";
import { DoneHeading } from "@/components/DoneHeading.tsx";
import { GroupHeading } from "@/components/layout/Group.tsx";
import { AreaHeader, Count } from "@/components/layout/AreaHeader.tsx";
import { TwoColumns } from "@/components/layout/TwoColumns.tsx";
import { EmptyState } from "@/components/layout/EmptyState.tsx";
import { dueBy } from "@taskhold/core/lib/cheer.ts";
import { today as todayOnDevice } from "@taskhold/core/lib/dates.ts";
import { useCheer } from "@taskhold/core/lib/use-cheer.ts";
import { useSettlingItems } from "@/lib/use-settling-items.ts";
import { cn } from "cn";

import { DeskScene } from "./DeskScene.tsx";
import { TodoRow } from "./TodoRow.tsx";
import { TodoSheet } from "./TodoSheet.tsx";
import { type TodoSection, todoBoard } from "@taskhold/core/features/todos/todo-board.ts";
import { usePendingTickIds, useTodos } from "@taskhold/core/features/todos/todos.hooks.ts";
import type { Todo } from "@taskhold/core/features/todos/todos.api.ts";

export function TodosPage() {
  const { todos, save, tick, untick, skip, putOff, takeBack, remove, clearDone, moveToChores } =
    useTodos();
  const [openId, setOpenId] = useState<string | null>(null);
  const today = todayOnDevice();
  const unsynced = usePendingTickIds();

  const { settling, touched, letGo, shown, isHeld, listRef } = useSettlingItems<Todo>();
  const board = todoBoard(todos, today, settling, shown(todos));
  const { cheer, ticked: cheerOn } = useCheer(todos, dueBy(today));

  function tickOff(todo: Todo) {
    if (!tick(todo, today, () => letGo(todo.id))) {
      setOpenId(todo.id);
      return;
    }
    cheerOn(todo);
    touched(todo.id, todo.repeat ? { ...todo, done: true } : undefined);
  }

  function openAgain(todo: Todo) {
    if (todo.repeat) letGo(todo.id);
    else touched(todo.id);
    untick(todo);
  }

  const row = (todo: Todo, soon = false) => (
    <TodoRow
      key={todo.id}
      todo={todo}
      today={today}
      soon={soon}
      settling={settling.has(todo.id)}
      unsynced={unsynced.has(todo.id)}
      nextDueOn={isHeld(todo.id) ? (todos.find((now) => now.id === todo.id)?.dueOn ?? null) : null}
      onDone={(isDone) => (isDone ? tickOff(todo) : openAgain(todo))}
      onOpen={() => setOpenId(todo.id)}
    />
  );

  const section = ({ group, label, todos: inGroup, count, late, soon }: TodoSection) => (
    <section
      key={group}
      aria-label={label}
      data-settle-group
      className="-mx-2 -mb-3 overflow-hidden px-2 pb-3"
    >
      <GroupHeading count={count} tone={late ? "alert" : "plain"}>
        {label}
      </GroupHeading>
      <ul className="card-group">{inGroup.map((todo) => row(todo, soon))}</ul>
    </section>
  );

  return (
    <>
      <AreaHeader
        title="To-dos"
        cheer={cheer}
        right={
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-area-on/12 pr-3 pl-[9px] text-[0.8125rem] font-[650] whitespace-nowrap">
            <LockIcon aria-hidden weight="bold" className="size-4" />
            Only you
          </span>
        }
        meta={
          <>
            <Count value={board.counts.open}>open</Count>
            {board.counts.overdue > 0 && <Count value={board.counts.overdue}>overdue</Count>}
            <Count value={board.counts.done}>done</Count>
          </>
        }
        scene={<DeskScene open={board.counts.open} overdue={board.counts.overdue} />}
      />

      <div ref={listRef} className="pt-1">
        <TwoColumns
          main={
            <>
              {board.empty && (
                <EmptyState
                  className={cn("mt-6", board.later.length > 0 && "max-xl:hidden")}
                  icon={board.empty.anyTodos ? CheckCircleIcon : NotePencilIcon}
                >
                  {board.empty.says}
                </EmptyState>
              )}
              {board.now.map(section)}
            </>
          }
          side={
            (board.later.length > 0 || board.done.length > 0) && (
              <>
                {board.later.map(section)}
                {board.done.length > 0 && (
                  <section aria-labelledby="todos-done" className="mt-2">
                    <DoneHeading id="todos-done" onClear={clearDone} />
                    <ul className="card-group">{board.done.map((todo) => row(todo))}</ul>
                    <p className="px-1 pt-3 text-[0.8125rem] text-muted-foreground">
                      Clearing deletes them for good, after a moment to undo.
                    </p>
                  </section>
                )}
              </>
            )
          }
        />
      </div>

      <TodoSheet
        todo={todos.find((todo) => todo.id === openId) ?? null}
        today={today}
        onSave={save}
        onDelete={() => openId && remove(openId)}
        onDone={(todo) => (todo.done ? openAgain(todo) : tickOff(todo))}
        onSkip={(todo) => skip(todo, today)}
        onPutOff={(todo) => putOff(todo, today)}
        onTakeBack={(todo) => takeBack(todo.id)}
        onMove={(todo, shareNotes) => moveToChores(todo.id, { shareNotes })}
        onClose={() => setOpenId(null)}
      />
    </>
  );
}
