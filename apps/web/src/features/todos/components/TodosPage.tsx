import { useState } from "react";

import { CheckCircleIcon, LockIcon, NotePencilIcon } from "@/components/icons.ts";
import { DoneHeading } from "@/components/DoneHeading.tsx";
import { GroupHeading } from "@/components/layout/Group.tsx";
import { AreaHeader, Count } from "@/components/layout/AreaHeader.tsx";
import { TwoColumns } from "@/components/layout/TwoColumns.tsx";
import { EmptyState } from "@/components/layout/EmptyState.tsx";
import { dueBy } from "@/lib/cheer.ts";
import { today as todayOnDevice } from "@/lib/dates.ts";
import { useCheer } from "@/lib/use-cheer.ts";
import { useSettlingItems } from "@/lib/use-settling-items.ts";
import { cn } from "cn";

import { DeskScene } from "./DeskScene.tsx";
import { TodoRow } from "./TodoRow.tsx";
import { TodoSheet } from "./TodoSheet.tsx";
import { type TodoSection, todoBoard } from "../todo-board.ts";
import { usePendingTickIds, useTodos } from "../todos.hooks.ts";
import type { Todo } from "../todos.api.ts";

/**
 * The viewer's private to-dos, grouped by when they're due. Square ticks and the "Only you" pill
 * say nobody else sees them. Adding happens in the dock's field.
 */
export function TodosPage() {
  const { todos, save, setDone, remove, clearDone, moveToChores } = useTodos();
  const [openId, setOpenId] = useState<string | null>(null);
  const today = todayOnDevice();
  const unsynced = usePendingTickIds();

  const { settling, touched, listRef } = useSettlingItems();
  const board = todoBoard(todos, today, settling);
  // The slab cheers when the last to-do due is ticked off
  const { cheer, ticked: cheerOn } = useCheer(todos, dueBy(today));

  const row = (todo: Todo) => (
    <TodoRow
      key={todo.id}
      todo={todo}
      today={today}
      settling={settling.has(todo.id)}
      unsynced={unsynced.has(todo.id)}
      onDone={(isDone) => {
        if (isDone) cheerOn(todo);
        touched(todo.id);
        setDone(todo.id, isDone);
      }}
      onOpen={() => setOpenId(todo.id)}
    />
  );

  const section = ({ group, label, todos: inGroup, count, late }: TodoSection) => (
    <section
      key={group}
      aria-label={label}
      data-settle-group
      className="-mx-2 -mb-3 overflow-hidden px-2 pb-3"
    >
      <GroupHeading count={count} tone={late ? "alert" : "plain"}>
        {label}
      </GroupHeading>
      <ul className="card-group">{inGroup.map(row)}</ul>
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

      {/* One list for the folding after a tick, whichever column a to-do is in */}
      <div ref={listRef} className="pt-1">
        <TwoColumns
          main={
            <>
              {board.empty && (
                // With to-dos further down, a phone goes straight to them; beside them on a wide
                // screen this column would otherwise be bare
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
                    <ul className="card-group">{board.done.map(row)}</ul>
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
        onSave={(changes) => save(openId ?? "", changes)}
        onDelete={() => openId && remove(openId)}
        onDone={(todo) => {
          touched(todo.id);
          setDone(todo.id, !todo.done);
        }}
        onMove={(todo) => moveToChores(todo.id)}
        onClose={() => setOpenId(null)}
      />
    </>
  );
}
