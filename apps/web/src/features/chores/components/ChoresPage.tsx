import { useState, type ReactNode } from "react";

import { CheckCircleIcon, PlusIcon, UserCircleDashedIcon } from "@/components/icons.ts";
import { AreaHeader, Count, Segments } from "@/components/layout/AreaHeader.tsx";
import { TwoColumns } from "@/components/layout/TwoColumns.tsx";
import { EmptyState } from "@/components/layout/EmptyState.tsx";
import { dueBy } from "@/lib/cheer.ts";
import { today as todayOnDevice } from "@/lib/dates.ts";
import { useCheer } from "@/lib/use-cheer.ts";
import { useSettlingItems } from "@/lib/use-settling-items.ts";
import { cn } from "cn";

import {
  choreCounts,
  choreGroups,
  filterChores,
  isDueNow,
  washingLine,
  type ChoreFilter,
} from "../chore-board.ts";
import { repeatLabel } from "../chore-dates.ts";
import type { Chore } from "../chores.api.ts";
import {
  useChoreActions,
  useChores,
  useManageChores,
  usePendingCompletionIds,
} from "../chores.hooks.ts";
import type { Member } from "./ChoreFields.tsx";
import { ChoreRow } from "./ChoreRow.tsx";
import { ChoreSheet } from "./ChoreSheet.tsx";
import { WashingScene } from "./WashingScene.tsx";

/** What most households share, offered while there are no chores yet */
const STARTERS = [
  { name: "Take out the bins", repeat: { every: 1, unit: "week" as const } },
  { name: "Clean the bathroom", repeat: { every: 1, unit: "week" as const } },
  { name: "Hoover", repeat: { every: 1, unit: "week" as const } },
  { name: "Water the plants", repeat: { every: 3, unit: "day" as const } },
  { name: "Change the sheets", repeat: { every: 2, unit: "week" as const } },
  { name: "Feed the cat", repeat: { every: 1, unit: "day" as const } },
];

/**
 * The household's chores, grouped by when they're due. The slab counts what's late and what's due
 * today; the ring on the right of each row marks it done. Adding happens in the dock's field. A
 * chore held while people are away waits in its own group, with the day it comes back.
 */
export function ChoresPage({
  viewer,
  members,
  notice,
}: {
  viewer: { id: string; name: string };
  members: Member[];
  /** Under the slab, over the list: time away, which another feature owns */
  notice?: ReactNode;
}) {
  const chores = useChores();
  const actions = useChoreActions(viewer);
  const unsynced = usePendingCompletionIds();
  const { add, clearDone } = useManageChores(members);
  const [filter, setFilter] = useState<ChoreFilter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const today = todayOnDevice();
  // A just-ticked chore shows done in its old place for a moment (its look is held). A repeating
  // chore is never "done" in the data: ticking it moves its due date on, so without the held
  // look it would jump straight to another group and the tick would never be seen.
  const { settling, touched, letGo, shown, isHeld, listRef } = useSettlingItems<Chore>();

  const onScreen = filterChores(shown(chores), filter, viewer.id);
  const open = onScreen.filter((chore) => !chore.done || settling.has(chore.id));
  const done = onScreen.filter((chore) => chore.done && !settling.has(chore.id));

  // The slab counts what the filter shows, as the list under it does
  const inFilter = filterChores(chores, filter, viewer.id);
  const counts = choreCounts(inFilter, today, viewer.id);
  // The slab cheers when this person ticks off the household's last chore due (away ones wait)
  const dueNow = dueBy(today);
  const { cheer, ticked: cheerOn } = useCheer(
    chores,
    (chore: Chore) => !chore.held && dueNow(chore),
  );

  function tick(chore: Chore) {
    cheerOn(chore);
    const after = actions.markDone(chore, today, () => letGo(chore.id));
    // Its old place and due date, but done, with this completion ("Done by you today")
    touched(chore.id, { ...chore, done: true, lastCompletion: after.lastCompletion });
  }

  const rowProps = (chore: Chore) => ({
    chore,
    // Held after a tick here: the chore as it is now says when it's next due
    justDone: isHeld(chore.id)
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
      letGo(chore.id);
      actions.undo(chore.id);
    },
    onOpen: () => setOpenId(chore.id),
  });

  const groups = choreGroups(open, today);
  const section = (group: (typeof groups)[number]) => {
    const left = group.chores.filter((chore) => !settling.has(chore.id)).length;
    return (
      <section
        key={group.kind}
        aria-label={group.ariaLabel}
        data-settle-group
        className="-mx-2 -mb-3 overflow-hidden px-2 pb-3"
      >
        <h2 className="flex items-baseline justify-between px-1 pt-5 pb-2">
          <span
            className={cn("text-sm font-[750]", group.kind === "overdue" && "text-destructive")}
          >
            {group.heading}
          </span>
          <span className="text-[0.8125rem] font-semibold text-muted-foreground tabular-nums">
            {group.kind === "today"
              ? left === 0
                ? "All done"
                : `${left} left`
              : group.chores.length}
          </span>
        </h2>
        <ul className="card-group">
          {group.chores.map((chore) => (
            <ChoreRow
              key={chore.id}
              soon={!isDueNow(group.kind)}
              backShown={group.backOn !== null}
              {...rowProps(chore)}
            />
          ))}
        </ul>
      </section>
    );
  };
  const dueGroups = groups.filter((group) => isDueNow(group.kind));
  const laterGroups = groups.filter((group) => !isDueNow(group.kind));

  return (
    <>
      <AreaHeader
        title="Chores"
        cheer={cheer}
        right={
          members.length > 1 && (
            <Segments
              label="Show"
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: "All" },
                { value: "mine", label: "Mine", count: counts.mine },
              ]}
            />
          )
        }
        meta={
          <>
            {chores.length === 0 ? (
              <>
                <Count value={0}>chores</Count>
                <span>Nothing due</span>
              </>
            ) : (
              <>
                {counts.overdue > 0 && <Count value={counts.overdue}>overdue</Count>}
                <Count value={counts.today}>today</Count>
                <Count value={counts.upcoming}>upcoming</Count>
                {counts.waiting > 0 && <Count value={counts.waiting}>waiting</Count>}
              </>
            )}
          </>
        }
        scene={
          <WashingScene
            chores={washingLine(inFilter, today)}
            dueNow={counts.overdue + counts.today}
          />
        }
      />

      {notice}

      {/* One list for the folding after a tick, whichever column a chore is in */}
      <div ref={listRef} className="pt-1">
        <TwoColumns
          main={
            <>
              {chores.length === 0 ? (
                <Starters
                  onPick={(starter) => add({ ...starter, dueOn: today, assigneeId: null })}
                />
              ) : (
                dueGroups.length === 0 && (
                  // With chores further down, a phone goes straight to them; beside them on a wide
                  // screen this column would otherwise be bare
                  <EmptyState
                    className={cn("mt-6", laterGroups.length > 0 && "max-xl:hidden")}
                    icon={CheckCircleIcon}
                  >
                    {laterGroups.length > 0
                      ? "Nothing due today."
                      : filter === "mine"
                        ? "Nothing assigned to you right now."
                        : "Nothing to do right now."}
                  </EmptyState>
                )
              )}
              {dueGroups.map(section)}
            </>
          }
          side={
            (laterGroups.length > 0 || done.length > 0) && (
              <>
                {laterGroups.map(section)}
                {done.length > 0 && (
                  <section aria-labelledby="chores-done" className="mt-2">
                    <h2
                      id="chores-done"
                      className="flex items-center justify-between px-1 pt-5 pb-2"
                    >
                      <span className="text-sm font-[750]">Done</span>
                      {/* Every done one-off chore goes, for everyone, not only the ones this filter shows */}
                      <button
                        type="button"
                        onClick={() => clearDone(chores.filter((chore) => chore.done))}
                        className="-my-3 -mr-2 min-h-11 rounded-lg px-2 text-sm font-[750] text-area-fg outline-none focus-visible:ring-3 focus-visible:ring-ring/80 active:opacity-60"
                      >
                        Clear done
                      </button>
                    </h2>
                    <ul className="card-group">
                      {done.map((chore) => (
                        <ChoreRow key={chore.id} {...rowProps(chore)} />
                      ))}
                    </ul>
                    <p className="px-1 pt-3 text-[0.8125rem] text-muted-foreground">
                      Clearing deletes them for everyone, after a moment to undo.
                    </p>
                  </section>
                )}
              </>
            )
          }
        />
      </div>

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
        Share the first chore
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Tap one to add it for anyone, or type your own in the field below.
      </p>
      <ul className="mt-3 card-group">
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
