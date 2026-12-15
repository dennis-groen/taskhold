import { useState, type ReactNode } from "react";

import { CheckCircleIcon, PlusIcon, UserCircleDashedIcon } from "@/components/icons.ts";
import { AreaHeader, Count, Segments } from "@/components/layout/AreaHeader.tsx";
import { EmptyState } from "@/components/layout/EmptyState.tsx";
import { dueGroup, rowDueLabel, today as todayOnDevice, type DueGroup } from "@/lib/dates.ts";
import { useSettlingItems } from "@/lib/use-settling-items.ts";
import { cn } from "cn";

import { midSentence, repeatLabel } from "../chore-dates.ts";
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

type Filter = "all" | "mine";

/**
 * Chores look a week ahead less than to-dos do: what isn't late or today is just upcoming. Chores
 * held while people are away wait in a group of their own, after what's coming up.
 */
const CHORE_GROUPS: { label: string; groups: DueGroup[] | "held" }[] = [
  { label: "Overdue", groups: ["overdue"] },
  { label: "Today", groups: ["today"] },
  { label: "Upcoming", groups: ["week", "later"] },
  { label: "Waiting", groups: "held" },
  { label: "No date", groups: ["anytime"] },
];

/** The day every one of `chores` is due, or null when they differ */
function sharedDay(chores: Chore[]): string | null {
  const [first, ...rest] = chores;
  const day = first?.dueOn ?? null;
  return day && rest.every((chore) => chore.dueOn === day) ? day : null;
}

/** The chores of `open` in a group, soonest first: a held chore's day can be later than its place */
function inGroupOf(open: Chore[], groups: DueGroup[] | "held", today: string): Chore[] {
  const chosen =
    groups === "held"
      ? open.filter((chore) => chore.held)
      : open.filter((chore) => !chore.held && groups.includes(dueGroup(chore.dueOn, today)));
  return chosen.toSorted((a, b) => (a.dueOn ?? "").localeCompare(b.dueOn ?? ""));
}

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
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const today = todayOnDevice();
  // A just-ticked chore shows done in its old place for a moment (its look is held). A repeating
  // chore is never "done" in the data: ticking it moves its due date on, so without the held
  // look it would jump straight to another group and the tick would never be seen.
  const { settling, touched, letGo, shown, isHeld, listRef } = useSettlingItems<Chore>();

  const onScreen = shown(chores).filter(
    (chore) => filter === "all" || chore.assignee?.id === viewer.id,
  );
  const open = onScreen.filter((chore) => !chore.done || settling.has(chore.id));
  const done = onScreen.filter((chore) => chore.done && !settling.has(chore.id));

  function tick(chore: Chore) {
    const after = actions.markDone(chore, today, () => letGo(chore.id));
    // Its old place and due date, but done, with this completion ("Done by you today")
    touched(chore.id, { ...chore, done: true, lastCompletion: after.lastCompletion });
  }

  const due = chores.filter((chore) => !chore.done && !chore.held);
  const waiting = chores.filter((chore) => !chore.done && chore.held).length;
  const overdue = due.filter((chore) => dueGroup(chore.dueOn, today) === "overdue").length;
  const dueToday = due.filter((chore) => dueGroup(chore.dueOn, today) === "today").length;
  const mine = due.filter((chore) => chore.assignee?.id === viewer.id).length;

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

  return (
    <>
      <AreaHeader
        title="Chores"
        right={
          members.length > 1 && (
            <Segments
              label="Show"
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: "All" },
                { value: "mine", label: "Mine", count: mine },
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
                {overdue > 0 && <Count value={overdue}>overdue</Count>}
                <Count value={dueToday}>today</Count>
                <Count value={due.length - overdue - dueToday}>upcoming</Count>
                {waiting > 0 && <Count value={waiting}>waiting</Count>}
              </>
            )}
          </>
        }
      />

      {notice}

      {chores.length === 0 ? (
        <Starters onPick={(starter) => add({ ...starter, dueOn: today, assigneeId: null })} />
      ) : (
        open.length === 0 && (
          <EmptyState className="mt-6" icon={CheckCircleIcon}>
            {filter === "mine" ? "Nothing assigned to you right now." : "Nothing to do right now."}
          </EmptyState>
        )
      )}

      <div ref={listRef} className="-mx-4 pt-1 sm:-mx-6 lg:mx-0">
        {CHORE_GROUPS.map(({ label, groups }) => {
          const inGroup = inGroupOf(open, groups, today);
          if (inGroup.length === 0) return null;
          const left = inGroup.filter((chore) => !settling.has(chore.id)).length;
          // Held chores that all come back the same day say it once, over them
          const back = groups === "held" ? sharedDay(inGroup) : null;
          const backOn = back && `back ${midSentence(rowDueLabel(back, today) ?? "Today")}`;
          const heading = backOn ? `${label} · ${backOn}` : label;
          return (
            <section
              key={label}
              // A comma where the screen shows a dot, which some screen readers read out
              aria-label={backOn ? `${label}, ${backOn}` : label}
              data-settle-group
              className="overflow-hidden"
            >
              <h2 className="flex items-baseline justify-between px-5 pt-4 pb-1">
                <span
                  className={cn("text-sm font-[750]", label === "Overdue" && "text-destructive")}
                >
                  {heading}
                </span>
                <span className="text-[0.8125rem] font-semibold text-muted-foreground tabular-nums">
                  {label === "Today" ? (left === 0 ? "All done" : `${left} left`) : inGroup.length}
                </span>
              </h2>
              <ul>
                {inGroup.map((chore) => (
                  <ChoreRow
                    key={chore.id}
                    soon={label !== "Overdue" && label !== "Today"}
                    backShown={back !== null}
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
          <ul>
            {done.map((chore) => (
              <ChoreRow key={chore.id} {...rowProps(chore)} />
            ))}
          </ul>
          <p className="px-5 pt-2 text-[0.8125rem] text-muted-foreground">
            Clearing deletes them for everyone, after a moment to undo.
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
        Share the first chore
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Tap one to add it for anyone, or type your own in the field below.
      </p>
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
