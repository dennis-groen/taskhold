// What a chore's sheet and a to-do's say alike: when it's due, and Skip this time and Put off with
// what each would do.
import { daysBetween, rowDueLabel, shortDate } from "@/lib/dates.ts";

/** A second choice under Mark done */
export type OtherAction = { action: "skip" | "putOff"; title: string; sub: string };

/** Skip this time and Put off, in that order, only those offered */
export function otherActions({
  skip,
  putOff,
}: {
  skip: { dueOn: string } | null;
  putOff: { dueOn: string } | null;
}): OtherAction[] {
  const others: OtherAction[] = [];
  if (skip) {
    others.push({
      action: "skip",
      title: "Skip this time",
      sub: `Next due ${shortDate(skip.dueOn)}`,
    });
  }
  if (putOff) others.push({ action: "putOff", title: "Put off", sub: "Due tomorrow" });
  return others;
}

/** What each does, `skipping` for Skip; null when neither is offered */
export function explainOthers(others: readonly OtherAction[], skipping: string): string | null {
  const offered = (action: OtherAction["action"]) => others.some((one) => one.action === action);
  const says = [
    offered("skip") && skipping,
    offered("putOff") && "Put off only changes the date.",
  ].filter(Boolean);
  return says.length > 0 ? says.join(" ") : null;
}

/** "Today", "Tomorrow", "3 days late", "No date"; late when it's past its date */
export function dueFact(dueOn: string | null, today: string): { text: string; late: boolean } {
  if (!dueOn) return { text: "No date", late: false };
  return { text: rowDueLabel(dueOn, today) ?? "Today", late: daysBetween(today, dueOn) < 0 };
}

export function capitalised(label: string): string {
  return label.charAt(0).toUpperCase() + label.slice(1);
}
