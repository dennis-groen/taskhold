import { dueGroup, rowDueLabel, type DueGroup, midSentence } from "../../lib/dates.ts";

import type { Chore } from "./chores.api.ts";

export type ChoreGroupKind = DueGroup | "waiting";

export type ChoreFilter = "all" | "mine";

export type ChoreGroup = {
  kind: ChoreGroupKind;
  label: string;
  heading: string;
  ariaLabel: string;
  chores: Chore[];
  backOn: string | null;
};

const GROUPS: { kind: ChoreGroupKind; label: string }[] = [
  { kind: "overdue", label: "Overdue" },
  { kind: "today", label: "Today" },
  { kind: "week", label: "This week" },
  { kind: "later", label: "Later" },
  { kind: "waiting", label: "Waiting" },
  { kind: "anytime", label: "No date" },
];

export function filterChores(
  chores: readonly Chore[],
  filter: ChoreFilter,
  {
    viewerId,
    today,
    settling = new Set(),
  }: { viewerId: string; today: string; settling?: ReadonlySet<string> },
): Chore[] {
  if (filter === "all") return [...chores];
  return chores.filter(
    (chore) =>
      chore.assignee?.id === viewerId ||
      isUpForGrabs(settling.has(chore.id) ? { ...chore, done: false } : chore, today),
  );
}

function isUpForGrabs(chore: Chore, today: string): boolean {
  return !chore.assignee && !chore.done && !chore.held && isDueNow(dueGroup(chore.dueOn, today));
}

export function isDueNow(kind: ChoreGroupKind): boolean {
  return kind === "overdue" || kind === "today";
}

export function choreGroups(open: readonly Chore[], today: string): ChoreGroup[] {
  return GROUPS.flatMap(({ kind, label }) => {
    const chosen =
      kind === "waiting"
        ? open.filter((chore) => chore.held)
        : open.filter((chore) => !chore.held && dueGroup(chore.dueOn, today) === kind);
    if (chosen.length === 0) return [];
    const chores = chosen.toSorted((a, b) => (a.dueOn ?? "").localeCompare(b.dueOn ?? ""));
    const backOn = kind === "waiting" ? sharedDay(chores) : null;
    const back = backOn && `back ${midSentence(rowDueLabel(backOn, today) ?? "Today")}`;
    return [
      {
        kind,
        label,
        heading: back ? `${label} · ${back}` : label,
        ariaLabel: back ? `${label}, ${back}` : label,
        chores,
        backOn,
      },
    ];
  });
}

function sharedDay(chores: Chore[]): string | null {
  const [first, ...rest] = chores;
  const day = first?.dueOn ?? null;
  return day && rest.every((chore) => chore.dueOn === day) ? day : null;
}

export type ChoreCounts = {
  overdue: number;
  today: number;
  upcoming: number;
  waiting: number;
  mine: number;
};

function dueOnly(chores: readonly Chore[]): Chore[] {
  return chores.filter((chore) => !chore.done && !chore.held);
}

export function overdueCount(chores: readonly Chore[], today: string): number {
  return dueOnly(chores).filter((chore) => dueGroup(chore.dueOn, today) === "overdue").length;
}

export function washingLine(chores: readonly Chore[], today: string): Chore[] {
  return choreGroups(dueOnly(chores), today).flatMap((group) => group.chores);
}

export function choreCounts(
  chores: readonly Chore[],
  today: string,
  viewerId: string,
): ChoreCounts {
  const due = dueOnly(chores);
  const overdue = overdueCount(chores, today);
  const dueToday = due.filter((chore) => dueGroup(chore.dueOn, today) === "today").length;
  return {
    overdue,
    today: dueToday,
    upcoming: due.length - overdue - dueToday,
    waiting: chores.filter((chore) => !chore.done && chore.held).length,
    mine: filterChores(due, "mine", { viewerId, today }).length,
  };
}
