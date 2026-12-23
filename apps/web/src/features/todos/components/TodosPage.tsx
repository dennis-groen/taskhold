import { useState } from "react";

import { CheckCircleIcon, LockIcon, NotePencilIcon } from "@/components/icons.ts";
import { AreaHeader, Count } from "@/components/layout/AreaHeader.tsx";
import { TwoColumns } from "@/components/layout/TwoColumns.tsx";
import { EmptyState } from "@/components/layout/EmptyState.tsx";
import { dueBy } from "@/lib/cheer.ts";
import { DUE_GROUPS, dueGroup, today as todayOnDevice } from "@/lib/dates.ts";
import { useCheer } from "@/lib/use-cheer.ts";
import { useSettlingItems } from "@/lib/use-settling-items.ts";
import { cn } from "cn";

import { DeskScene } from "./DeskScene.tsx";
import { TodoRow } from "./TodoRow.tsx";
import { TodoSheet } from "./TodoSheet.tsx";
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
  // Just-ticked to-dos stay among the open ones for a moment, so a slip can be untapped in place
  const open = todos.filter((todo) => !todo.done || settling.has(todo.id));
  const done = todos.filter((todo) => todo.done && !settling.has(todo.id));
  const overdue = todos.filter(
    (todo) => !todo.done && dueGroup(todo.dueOn, today) === "overdue",
  ).length;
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

  const sections = DUE_GROUPS.map(({ group, label }) => ({
    group,
    label,
    inGroup: open.filter((todo) => dueGroup(todo.dueOn, today) === group),
  })).filter(({ inGroup }) => inGroup.length > 0);
  const isNow = ({ group }: (typeof sections)[number]) => group === "overdue" || group === "today";
  const section = ({ group, label, inGroup }: (typeof sections)[number]) => (
    <section
      key={group}
      aria-label={label}
      data-settle-group
      className="-mx-2 -mb-3 overflow-hidden px-2 pb-3"
    >
      <h2 className="flex items-baseline justify-between px-1 pt-5 pb-2">
        <span className={cn("text-sm font-[750]", group === "overdue" && "text-destructive")}>
          {label}
        </span>
        <span className="text-[0.8125rem] font-semibold text-muted-foreground tabular-nums">
          {inGroup.length}
        </span>
      </h2>
      <ul className="card-group">{inGroup.map(row)}</ul>
    </section>
  );
  const nowSections = sections.filter(isNow);
  const laterSections = sections.filter((each) => !isNow(each));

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
            <Count value={todos.filter((todo) => !todo.done).length}>open</Count>
            {overdue > 0 && <Count value={overdue}>overdue</Count>}
            <Count value={todos.length - todos.filter((todo) => !todo.done).length}>done</Count>
          </>
        }
        scene={<DeskScene open={todos.filter((todo) => !todo.done).length} overdue={overdue} />}
      />

      {/* One list for the folding after a tick, whichever column a to-do is in */}
      <div ref={listRef} className="pt-1">
        <TwoColumns
          main={
            <>
              {nowSections.length === 0 && (
                // With to-dos further down, a phone goes straight to them; beside them on a wide
                // screen this column would otherwise be bare
                <EmptyState
                  className={cn("mt-6", laterSections.length > 0 && "max-xl:hidden")}
                  icon={todos.length > 0 ? CheckCircleIcon : NotePencilIcon}
                >
                  {laterSections.length > 0
                    ? "Nothing due today."
                    : done.length > 0
                      ? "Nothing left to do."
                      : "Nothing here yet. Jot down something you need to do, like Renew passport."}
                </EmptyState>
              )}
              {nowSections.map(section)}
            </>
          }
          side={
            (laterSections.length > 0 || done.length > 0) && (
              <>
                {laterSections.map(section)}
                {done.length > 0 && (
                  <section aria-labelledby="todos-done" className="mt-2">
                    <h2
                      id="todos-done"
                      className="flex items-center justify-between px-1 pt-5 pb-2"
                    >
                      <span className="text-sm font-[750]">Done</span>
                      <button
                        type="button"
                        onClick={clearDone}
                        className="-my-3 -mr-2 min-h-11 rounded-lg px-2 text-sm font-[750] text-area-fg outline-none focus-visible:ring-3 focus-visible:ring-ring/80 active:opacity-60"
                      >
                        Clear done
                      </button>
                    </h2>
                    <ul className="card-group">{done.map(row)}</ul>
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
