import { useState } from "react";

import { CheckCircleIcon, PlusIcon, UserCircleDashedIcon } from "@/components/icons.ts";
import { AreaHeader, Count, Segments } from "@/components/layout/AreaHeader.tsx";
import { EmptyState } from "@/components/layout/EmptyState.tsx";
import { dueGroup, today as todayOnDevice, type DueGroup } from "@/lib/dates.ts";
import { useSettlingItems } from "@/lib/use-settling-items.ts";
import { cn } from "cn";

import { repeatLabel } from "../chore-dates.ts";
import type { Chore } from "../chores.api.ts";
import {
  useChoreActions,
  useChores,
  useManageChores,
  usePendingCompletionIds,
} from "../chores.hooks.ts";
import type { Member } from "./ChoreForm.tsx";
import { ChoreRow } from "./ChoreRow.tsx";
import { ChoreSheet } from "./ChoreSheet.tsx";
import { m } from "@/paraglide/messages.js";

type Filter = "all" | "mine";

/** Chores look a week ahead less than to-dos do: what isn't late or today is just upcoming */
const CHORE_GROUPS: { id: string; label: string; groups: DueGroup[] }[] = [
  { id: "overdue", label: m.due_group_overdue(), groups: ["overdue"] },
  { id: "today", label: m.due_group_today(), groups: ["today"] },
  { id: "upcoming", label: m.chores_group_upcoming(), groups: ["week", "later"] },
  { id: "anytime", label: m.due_group_anytime(), groups: ["anytime"] },
];

/** What most households share, offered while there are no chores yet */
const STARTERS = [
  { name: m.chores_starter_bins(), repeat: { every: 1, unit: "week" as const } },
  { name: m.chores_starter_bathroom(), repeat: { every: 1, unit: "week" as const } },
  { name: m.chores_starter_hoover(), repeat: { every: 1, unit: "week" as const } },
  { name: m.chores_starter_plants(), repeat: { every: 3, unit: "day" as const } },
  { name: m.chores_starter_sheets(), repeat: { every: 2, unit: "week" as const } },
  { name: m.chores_starter_cat(), repeat: { every: 1, unit: "day" as const } },
];

/**
 * The household's chores, grouped by when they're due. The slab counts what's late and what's due
 * today; the ring on the right of each row marks it done. Adding happens in the dock's field.
 */
export function ChoresPage({
  viewer,
  members,
}: {
  viewer: { id: string; name: string };
  members: Member[];
}) {
  const chores = useChores();
  const actions = useChoreActions(viewer);
  const unsynced = usePendingCompletionIds();
  const { add, clearDone } = useManageChores(members);
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const today = todayOnDevice();
  const { settling, touched, listRef } = useSettlingItems();
  // How each just-ticked chore looked when it was ticked, shown done in its old place for a
  // moment. A repeating chore is never "done" in the data: ticking it moves its due date on, so
  // without this it would jump straight to another group and the tick would never be seen.
  const [ticked, setTicked] = useState<ReadonlyMap<string, Chore>>(() => new Map());

  const onScreen = chores.map((chore) =>
    settling.has(chore.id) ? (ticked.get(chore.id) ?? chore) : chore,
  );
  const shown = onScreen.filter((chore) => filter === "all" || chore.assignee?.id === viewer.id);
  const open = shown.filter((chore) => !chore.done || settling.has(chore.id));
  const done = shown.filter((chore) => chore.done && !settling.has(chore.id));

  /** `asDone` is the chore as just ticked off; null lets go of a held one */
  function hold(chore: Chore, asDone: Chore | null) {
    setTicked((current) => {
      const next = new Map(current);
      if (asDone) next.set(chore.id, asDone);
      else next.delete(chore.id);
      return next;
    });
    touched(chore.id);
  }

  function tick(chore: Chore) {
    const after = actions.markDone(chore, today, () => hold(chore, null));
    // Its old place and due date, but done, with this completion ("Done by you today")
    hold(chore, { ...chore, done: true, lastCompletion: after.lastCompletion });
  }

  const due = chores.filter((chore) => !chore.done);
  const overdue = due.filter((chore) => dueGroup(chore.dueOn, today) === "overdue").length;
  const dueToday = due.filter((chore) => dueGroup(chore.dueOn, today) === "today").length;
  const mine = due.filter((chore) => chore.assignee?.id === viewer.id).length;

  const rowProps = (chore: Chore) => ({
    chore,
    // Held after a tick here: the chore as it is now says when it's next due
    justDone:
      settling.has(chore.id) && ticked.has(chore.id)
        ? {
            dueOn: chore.repeat ? (chores.find((now) => now.id === chore.id)?.dueOn ?? null) : null,
          }
        : undefined,
    today,
    viewerId: viewer.id,
    onComplete: () => tick(chore),
    settling: settling.has(chore.id),
    unsynced: unsynced.has(chore.id),
    onUndo: () => {
      hold(chore, null);
      actions.undo(chore.id);
    },
    onOpen: () => setOpenId(chore.id),
  });

  return (
    <>
      <AreaHeader
        title={m.chores_title()}
        right={
          members.length > 1 && (
            <Segments
              label={m.chores_filter_show()}
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: m.chores_filter_all() },
                { value: "mine", label: m.chores_filter_mine(), count: mine },
              ]}
            />
          )
        }
        meta={
          <>
            {chores.length === 0 ? (
              <>
                <Count value={0}>{m.chores_count_chores({ count: 0 })}</Count>
                <span>{m.chores_nothing_due()}</span>
              </>
            ) : (
              <>
                {overdue > 0 && (
                  <Count value={overdue}>{m.chores_count_overdue({ count: overdue })}</Count>
                )}
                <Count value={dueToday}>{m.chores_count_today({ count: dueToday })}</Count>
                <Count value={due.length - overdue - dueToday}>
                  {m.chores_count_upcoming({ count: due.length - overdue - dueToday })}
                </Count>
              </>
            )}
          </>
        }
      />

      {chores.length === 0 ? (
        <Starters onPick={(starter) => add({ ...starter, dueOn: today, assigneeId: null })} />
      ) : (
        open.length === 0 && (
          <EmptyState className="mt-6" icon={CheckCircleIcon}>
            {filter === "mine" ? m.chores_nothing_assigned() : m.chores_nothing_to_do()}
          </EmptyState>
        )
      )}

      <div ref={listRef} className="-mx-4 pt-1 sm:-mx-6 lg:mx-0">
        {CHORE_GROUPS.map(({ id, label, groups }) => {
          const inGroup = open.filter((chore) => groups.includes(dueGroup(chore.dueOn, today)));
          if (inGroup.length === 0) return null;
          const left = inGroup.filter((chore) => !settling.has(chore.id)).length;
          return (
            <section key={id} aria-label={label} data-settle-group className="overflow-hidden">
              <h2 className="flex items-baseline justify-between px-5 pt-4 pb-1">
                <span className={cn("text-sm font-[750]", id === "overdue" && "text-destructive")}>
                  {label}
                </span>
                <span className="text-[0.8125rem] font-semibold text-muted-foreground tabular-nums">
                  {id === "today"
                    ? left === 0
                      ? m.chores_all_done()
                      : m.chores_left({ count: left })
                    : inGroup.length}
                </span>
              </h2>
              <ul>
                {inGroup.map((chore) => (
                  <ChoreRow
                    key={chore.id}
                    soon={id === "upcoming" || id === "anytime"}
                    {...rowProps(chore)}
                  />
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {done.length > 0 && (
        <section aria-labelledby="chores-done" className="-mx-4 mt-2 sm:-mx-6 lg:mx-0">
          <h2 id="chores-done" className="flex items-center justify-between px-5 pt-4 pb-1">
            <span className="text-sm font-[750]">{m.chores_done_heading()}</span>
            {/* Every done one-off chore goes, for everyone, not only the ones this filter shows */}
            <button
              type="button"
              onClick={() => clearDone(chores.filter((chore) => chore.done))}
              className="-my-3 -mr-2 min-h-11 rounded-lg px-2 text-sm font-[750] text-area-fg outline-none focus-visible:ring-3 focus-visible:ring-ring/80 active:opacity-60"
            >
              {m.chores_clear_done()}
            </button>
          </h2>
          <ul>
            {done.map((chore) => (
              <ChoreRow key={chore.id} {...rowProps(chore)} />
            ))}
          </ul>
          <p className="px-5 pt-2 text-[0.8125rem] text-muted-foreground">
            {m.chores_clear_done_hint()}
          </p>
        </section>
      )}

      <ChoreSheet
        chore={chores.find((chore) => chore.id === openId) ?? null}
        members={members}
        viewer={viewer}
        today={today}
        onComplete={tick}
        onUndo={actions.undo}
        onClose={() => setOpenId(null)}
      />
    </>
  );
}

/** No chores yet: one tap shares a common one, due today and for anyone */
function Starters({ onPick }: { onPick: (starter: (typeof STARTERS)[number]) => void }) {
  return (
    <section aria-labelledby="chore-starters" className="mt-6">
      <h2 id="chore-starters" className="text-[1.375rem] font-[800] tracking-[-0.01em]">
        {m.chores_first_chore()}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{m.chores_first_chore_hint()}</p>
      <ul className="mt-3 -mx-4 sm:-mx-6 lg:mx-0">
        {STARTERS.map((starter, index) => (
          <li key={starter.name} className="relative">
            {index > 0 && (
              <span aria-hidden className="absolute inset-x-0 top-0 ml-[3.75rem] h-px bg-border" />
            )}
            <button
              type="button"
              onClick={() => onPick(starter)}
              className="group/starter flex w-full items-center gap-3 py-2.5 pr-4 pl-5 text-left outline-none transition-colors duration-150 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/80 focus-visible:ring-inset active:bg-muted/70 lg:rounded-2xl"
            >
              <UserCircleDashedIcon aria-hidden className="size-7 shrink-0 text-line-strong" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[1.0625rem] font-semibold">
                  {starter.name}
                </span>
                <span className="block text-sm text-muted-foreground">
                  {repeatLabel(starter.repeat)}
                </span>
              </span>
              <span
                aria-hidden
                className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-area-tint text-area-fg transition-transform duration-150 ease-(--ease-out) group-active/starter:scale-[0.92] motion-reduce:group-active/starter:scale-100"
              >
                <PlusIcon weight="bold" className="size-5" />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
