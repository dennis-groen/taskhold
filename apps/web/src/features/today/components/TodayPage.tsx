import { useRef, useState, type ReactNode } from "react";

import { ForkKnifeIcon } from "@/components/icons.ts";
import { AreaHeader, Count } from "@/components/layout/AreaHeader.tsx";
import { Group, GroupHeading } from "@/components/layout/Group.tsx";
import { SettingLink } from "@/components/layout/SettingRow.tsx";
import { TwoColumns } from "@/components/layout/TwoColumns.tsx";
import { useKeptFocus } from "@/lib/use-kept-focus.ts";
import { useMediaQuery } from "@/lib/use-media-query.ts";
import { useSettlingItems } from "@/lib/use-settling-items.ts";
import { groupCount, shortDate } from "@taskhold/core/lib/dates.ts";
import { useCheer } from "@taskhold/core/lib/use-cheer.ts";
import { cn } from "cn";

import {
  ticked,
  todayBoard,
  whatsLeft,
  type TodayCounts,
  type TodayTask,
} from "@taskhold/core/features/today/today-board.ts";
import type { NowLine } from "@taskhold/core/features/today/today-now.ts";
import { todayPicture } from "@taskhold/core/features/today/today-scene.ts";
import type { Starter } from "@taskhold/core/features/today/today-start.ts";
import { DoneToday } from "./DoneToday.tsx";
import { NowLines } from "./NowLines.tsx";
import { StartHere } from "./StartHere.tsx";
import { TodayLists, type TodayList } from "./TodayLists.tsx";
import { TodayRow } from "./TodayRow.tsx";
import { TodayScene } from "./TodayScene.tsx";

const LARGE_TEXT = "(width < 19rem)";

const isDue = ({ group }: TodayTask) => group === "overdue" || group === "today";

export type OpenTask = {
  openId: string | null;
  tick: (id: string) => void;
  letGo: (id: string) => void;
  close: () => void;
};

export function TodayPage({
  today,
  viewerName,
  people,
  tasks,
  unsynced,
  now,
  lists,
  starters,
  lunches,
  onTick,
  onUntick,
  renderSheets,
}: {
  today: string;
  viewerName: string;
  people: { id: string; name: string; out: boolean }[];
  tasks: TodayTask[];
  unsynced: ReadonlySet<string>;
  now: { top: NowLine[]; below: NowLine[] };
  lists: TodayList[];
  starters: Starter[];
  lunches: number | undefined;
  onTick: (id: string, onUndo: () => void) => boolean;
  onUntick: (id: string) => void;
  renderSheets: (open: OpenTask) => ReactNode;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const largeText = useMediaQuery(LARGE_TEXT);
  const {
    settling,
    touched,
    letGo: release,
    shown,
    listRef,
  } = useSettlingItems<TodayTask>({
    steady: true,
  });
  const board = todayBoard(tasks, shown(tasks));
  const { cheer, ticked: cheerOn } = useCheer(tasks, isDue);
  useKeptFocus(
    pageRef,
    (root) => root.querySelector<HTMLElement>("[data-done-today-trigger]"),
    tasks.length > 0,
  );

  function letGo(id: string) {
    release(id);
    setSaid(null);
  }

  function tick(id: string) {
    if (!onTick(id, () => letGo(id))) {
      setOpenId(id);
      return;
    }
    const task = tasks.find((each) => each.id === id);
    if (!task) return;
    cheerOn(task);
    touched(task.id, ticked(task));
    setSaid(task.name);
  }

  function untick(id: string) {
    letGo(id);
    onUntick(id);
  }

  const row = (task: TodayTask) => (
    <TodayRow
      key={task.id}
      task={task}
      settling={settling.has(task.id)}
      unsynced={unsynced.has(task.id)}
      onTick={() => tick(task.id)}
      onUntick={() => untick(task.id)}
      onOpen={() => setOpenId(task.id)}
    />
  );
  const nowLines = <NowLines label="Now" lines={now.top} className="mt-2 -mb-1" />;

  return (
    <div ref={pageRef}>
      <AreaHeader
        title="Today"
        cheer={cheer}
        meta={
          <>
            <span>{shortDate(today)}</span>
            <WhatsDue counts={board.counts} />
          </>
        }
        scene={
          !largeText && (
            <TodayScene
              picture={todayPicture([...board.overdue, ...board.today])}
              people={people}
              viewerName={viewerName}
            />
          )
        }
      />
      <output className="sr-only">{said && `${said} done. ${whatsLeft(board.counts)}.`}</output>

      <TwoColumns
        main={
          <>
            {!largeText && nowLines}
            <div ref={listRef} data-focus-zone>
              <Tasks group="overdue" tasks={board.overdue} row={row} />
              <Tasks group="today" tasks={board.today} row={row} />
              <Tasks group="coming" tasks={board.coming} row={row} />
            </div>
            {board.done.length > 0 && (
              <DoneToday count={board.done.length}>{board.done.map(row)}</DoneToday>
            )}
            {largeText && nowLines}
            <NowLines label="Away" lines={now.below} className="mt-3" />
            <StartHere starters={starters} />
          </>
        }
        side={
          <>
            <TodayLists lists={lists} />
            <Group className="mt-6">
              <SettingLink
                to="/meals"
                leading={
                  <span className="grid size-full place-items-center rounded-[inherit] bg-(--meal-tint) text-(--meal-fg)">
                    <ForkKnifeIcon className="size-[22px]" />
                  </span>
                }
                title="Meals"
                sub={
                  lunches ? `${lunches} of 7 lunches planned this week` : "Plan this week's lunches"
                }
              />
            </Group>
          </>
        }
      />

      {renderSheets({
        openId,
        tick,
        letGo,
        close: () => setOpenId(null),
      })}
    </div>
  );
}

function WhatsDue({ counts }: { counts: TodayCounts }) {
  if (counts.overdue + counts.today === 0) {
    return <b className="text-count text-[1.0625rem]">{whatsLeft(counts)}</b>;
  }
  return (
    <>
      {counts.overdue > 0 && <Count value={counts.overdue}>overdue</Count>}
      {counts.today > 0 && <Count value={counts.today}>today</Count>}
    </>
  );
}

const HEADINGS = { overdue: "Overdue", today: "Due today", coming: "Coming up" } as const;

function Tasks({
  group,
  tasks,
  row,
}: {
  group: keyof typeof HEADINGS;
  tasks: TodayTask[];
  row: (task: TodayTask) => ReactNode;
}) {
  if (tasks.length === 0) return null;
  const heading = HEADINGS[group];
  const soon = group === "coming";
  const { count, late } = groupCount(group, tasks);
  return (
    <section
      aria-label={heading}
      data-settle-group
      className={cn("-mx-2 -mb-3 overflow-hidden px-2 pb-3", soon && "waits-for-taps")}
    >
      <GroupHeading tone={late ? "alert" : "plain"} count={soon ? undefined : count}>
        {heading}
      </GroupHeading>
      <ul className="card-group">{tasks.map(row)}</ul>
    </section>
  );
}
