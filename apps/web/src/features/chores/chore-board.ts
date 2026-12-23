// The household's chores as the Chores page lays them out: which group each goes in, what the
// groups are called, and what the header and the Chores tab's badge count. Pure, so the page, the
// badge and the wide-screen rail can't disagree.
import { dueGroup, rowDueLabel, type DueGroup } from "@/lib/dates.ts";

import { midSentence } from "./chore-dates.ts";
import type { Chore } from "./chores.api.ts";

export type ChoreGroupKind = DueGroup | "waiting";

/** Whose chores the page shows */
export type ChoreFilter = "all" | "mine";

export type ChoreGroup = {
  kind: ChoreGroupKind;
  label: string;
  /** The label, with "· back Mon 28 Dec" when every held chore in it comes back the same day */
  heading: string;
  /** The heading with a comma where the screen shows a dot, which some screen readers read out */
  ariaLabel: string;
  /** Soonest first */
  chores: Chore[];
  /** The day every chore in the group comes back, for Waiting; null otherwise */
  backOn: string | null;
};

/**
 * The groups to-dos have too, so the week ahead stands apart from what's further off. Chores held
 * while people are away wait in a group of their own, after what's coming up.
 */
const GROUPS: { kind: ChoreGroupKind; label: string }[] = [
  { kind: "overdue", label: "Overdue" },
  { kind: "today", label: "Today" },
  { kind: "week", label: "This week" },
  { kind: "later", label: "Later" },
  { kind: "waiting", label: "Waiting" },
  { kind: "anytime", label: "No date" },
];

/** `chores` as the filter shows them, which the header counts and hangs on its line too */
export function filterChores(
  chores: readonly Chore[],
  filter: ChoreFilter,
  viewerId: string,
): Chore[] {
  return chores.filter((chore) => filter === "all" || chore.assignee?.id === viewerId);
}

/** Whether a group's chores are due already; the rest are quieter, so these stand out */
export function isDueNow(kind: ChoreGroupKind): boolean {
  return kind === "overdue" || kind === "today";
}

/** The groups `open` falls into on `today`, in page order, leaving out empty ones */
export function choreGroups(open: readonly Chore[], today: string): ChoreGroup[] {
  return GROUPS.flatMap(({ kind, label }) => {
    const chosen =
      kind === "waiting"
        ? open.filter((chore) => chore.held)
        : open.filter((chore) => !chore.held && dueGroup(chore.dueOn, today) === kind);
    if (chosen.length === 0) return [];
    // A held chore's day can be later than its place, so each group sorts its own
    const chores = chosen.toSorted((a, b) => (a.dueOn ?? "").localeCompare(b.dueOn ?? ""));
    // Held chores that all come back the same day say it once, over them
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

/** The day every one of `chores` is due, or null when they differ */
function sharedDay(chores: Chore[]): string | null {
  const [first, ...rest] = chores;
  const day = first?.dueOn ?? null;
  return day && rest.every((chore) => chore.dueOn === day) ? day : null;
}

export type ChoreCounts = {
  overdue: number;
  today: number;
  /** Everything else still to do that isn't held: this week, later and no date */
  upcoming: number;
  /** Held while people are away (GLOSSARY.md: Held) */
  waiting: number;
  /** Still to do, not held, and assigned to the viewer */
  mine: number;
};

/** Chores still to do and not held: what's due */
function dueOnly(chores: readonly Chore[]): Chore[] {
  return chores.filter((chore) => !chore.done && !chore.held);
}

/** How many chores are late on `today`, for the header and the Chores tab's badge alike */
export function overdueCount(chores: readonly Chore[], today: string): number {
  return dueOnly(chores).filter((chore) => dueGroup(chore.dueOn, today) === "overdue").length;
}

/** The chores on the header's washing line, soonest first: open ones that aren't held */
export function washingLine(chores: readonly Chore[], today: string): Chore[] {
  return choreGroups(dueOnly(chores), today).flatMap((group) => group.chores);
}

/** What the Chores page's header counts. Done chores never count, and held ones only as waiting. */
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
    mine: due.filter((chore) => chore.assignee?.id === viewerId).length,
  };
}
