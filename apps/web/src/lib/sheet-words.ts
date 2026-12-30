import { daysBetween, rowDueLabel, shortDate } from "@/lib/dates.ts";

export type OtherAction = { action: "skip" | "putOff"; title: string; sub: string };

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

export function explainOthers(others: readonly OtherAction[], skipping: string): string | null {
  const offered = (action: OtherAction["action"]) => others.some((one) => one.action === action);
  const says = [
    offered("skip") && skipping,
    offered("putOff") && "Put off only changes the date.",
  ].filter(Boolean);
  return says.length > 0 ? says.join(" ") : null;
}

export function dueFact(dueOn: string | null, today: string): { text: string; late: boolean } {
  if (!dueOn) return { text: "No date", late: false };
  return { text: rowDueLabel(dueOn, today) ?? "Today", late: daysBetween(today, dueOn) < 0 };
}

export function capitalised(label: string): string {
  return label.charAt(0).toUpperCase() + label.slice(1);
}
