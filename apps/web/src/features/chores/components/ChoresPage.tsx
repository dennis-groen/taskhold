import { useState, type ReactNode } from "react";

import { CheckCircleIcon, PlusIcon, UserCircleDashedIcon } from "@/components/icons.ts";
import { DoneHeading } from "@/components/DoneHeading.tsx";
import { GroupHeading } from "@/components/layout/Group.tsx";
import { AreaHeader, Count, Segments } from "@/components/layout/AreaHeader.tsx";
import { TwoColumns } from "@/components/layout/TwoColumns.tsx";
import { EmptyState } from "@/components/layout/EmptyState.tsx";
import { dueBy } from "@taskhold/core/lib/cheer.ts";
import { groupCount, today as todayOnDevice } from "@taskhold/core/lib/dates.ts";
import { useCheer } from "@taskhold/core/lib/use-cheer.ts";
import { useSettlingItems } from "@/lib/use-settling-items.ts";
import { repeatLabel } from "@taskhold/core/lib/repeat-rules.ts";
import { cn } from "cn";

import {
  choreCounts,
  choreGroups,
  filterChores,
  isDueNow,
  washingLine,
  type ChoreFilter,
} from "@taskhold/core/features/chores/chore-board.ts";
import type { Chore } from "@taskhold/core/features/chores/chores.api.ts";
import {
  useChoreActions,
  useChores,
  useManageChores,
  usePendingCompletionIds,
} from "@taskhold/core/features/chores/chores.hooks.ts";
import type { Member } from "./ChoreFields.tsx";
import { ChoreRow } from "./ChoreRow.tsx";
import { ChoreSheet } from "./ChoreSheet.tsx";
import { WashingScene } from "./WashingScene.tsx";

const STARTERS = [
  { name: "Take out the bins", repeat: { every: 1, unit: "week" as const } },
  { name: "Clean the bathroom", repeat: { every: 1, unit: "week" as const } },
  { name: "Hoover", repeat: { every: 1, unit: "week" as const } },
  { name: "Water the plants", repeat: { every: 3, unit: "day" as const } },
  { name: "Change the sheets", repeat: { every: 2, unit: "week" as const } },
  { name: "Feed the cat", repeat: { every: 1, unit: "day" as const } },
];

export function ChoresPage({
  viewer,
  members,
  notice,
}: {
  viewer: { id: string; name: string };
  members: Member[];
  notice?: ReactNode;
}) {
  const chores = useChores();
  const actions = useChoreActions(viewer);
  const unsynced = usePendingCompletionIds();
  const { add, clearDone } = useManageChores(members);
  const [filter, setFilter] = useState<ChoreFilter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const today = todayOnDevice();
  const { settling, touched, letGo, shown, isHeld, listRef } = useSettlingItems<Chore>();

  const onScreen = filterChores(shown(chores), filter, {
    viewerId: viewer.id,
    today,
    settling,
  });
  const open = onScreen.filter((chore) => !chore.done || settling.has(chore.id));
  const done = onScreen.filter((chore) => chore.done && !settling.has(chore.id));

  const inFilter = filterChores(chores, filter, { viewerId: viewer.id, today });
  const counts = choreCounts(inFilter, today, viewer.id);
  const dueNow = dueBy(today);
  const { cheer, ticked: cheerOn } = useCheer(
    chores,
    (chore: Chore) => !chore.held && dueNow(chore),
  );

  function tick(chore: Chore) {
    cheerOn(chore);
    const after = actions.markDone(chore, today, () => letGo(chore.id));
    touched(chore.id, { ...chore, done: true, lastCompletion: after.lastCompletion });
  }

  const rowProps = (chore: Chore) => ({
    chore,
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
      if (chore.lastCompletion) actions.undo(chore.id, chore.lastCompletion.id);
    },
    onOpen: () => setOpenId(chore.id),
  });

  const groups = choreGroups(open, today);
  const section = (group: (typeof groups)[number]) => {
    const { count, late } = groupCount(group.kind, group.chores);
    return (
      <section
        key={group.kind}
        aria-label={group.ariaLabel}
        data-settle-group
        className="-mx-2 -mb-3 overflow-hidden px-2 pb-3"
      >
        <GroupHeading count={count} tone={late ? "alert" : "plain"}>
          {group.heading}
        </GroupHeading>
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

      <div ref={listRef} className="pt-1">
        <TwoColumns
          main={
            <>
              {chores.length === 0 ? (
                <Starters
                  onPick={(starter) =>
                    add({ ...starter, dueOn: today, assigneeId: null, notes: null })
                  }
                />
              ) : (
                dueGroups.length === 0 && (
                  <EmptyState
                    className={cn("mt-6", laterGroups.length > 0 && "max-xl:hidden")}
                    icon={CheckCircleIcon}
                  >
                    {laterGroups.length > 0
                      ? "Nothing due today."
                      : filter === "mine"
                        ? "Nothing for you right now."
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
                    <DoneHeading
                      id="chores-done"
                      onClear={() => clearDone(chores.filter((chore) => chore.done))}
                    />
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
