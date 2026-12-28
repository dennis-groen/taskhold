import { useId, type ReactNode } from "react";

import { RepeatIcon, SuitcaseRollingIcon } from "@/components/icons.ts";
import { MemberMark } from "@/components/MemberMark.tsx";
import { Checkbox } from "@/components/ui/checkbox";
import { youOrFirstName } from "@/lib/shared-with.ts";
import { daysBetween, pastDateLabel, rowDueLabel, midSentence, onDay } from "@/lib/dates.ts";
import { repeatLabel } from "@/lib/repeat-rules.ts";
import { cn } from "cn";

import { heldUntil } from "../chore-dates.ts";
import type { Chore } from "../chores.api.ts";
import { AssigneeMark } from "./AssigneeMark.tsx";

/**
 * One chore: whose it is on the left, the ring on the right marks it done, and tapping the rest
 * opens it. The second line says when it's due, or for a done chore who did it.
 */
export function ChoreRow({
  chore,
  today,
  viewerId,
  soon = false,
  backShown,
  settling = false,
  unsynced = false,
  justDone,
  onComplete,
  onUndo,
  onOpen,
}: {
  chore: Chore;
  today: string;
  viewerId: string;
  /** Not due yet: a lighter name and an empty ring, so today's and late chores stand out */
  soon?: boolean;
  /** Held, under a heading that already says the day it comes back: the row needn't */
  backShown?: boolean;
  /** Just ticked or unticked here, and held in place for a moment (lib/settling.ts) */
  settling?: boolean;
  /** Marked done on this phone and still waiting to sync: its tick says so */
  unsynced?: boolean;
  /** Marked done here a moment ago: the row says so, and when it's due next */
  justDone?: { dueOn: string | null };
  onComplete: () => void;
  onUndo: () => void;
  onOpen: () => void;
}) {
  const nameId = useId();
  const subId = useId();
  const doneBy = chore.lastCompletion?.completedBy;
  const sub = choreSubParts(chore, { today, viewerId, backShown: backShown === true }, justDone);

  return (
    <li
      data-settling={settling ? (chore.done ? "checked" : "open") : undefined}
      className="relative flex min-h-16 items-center gap-1 pr-4 pl-5 ticks-left:flex-row-reverse ticks-left:pr-5 ticks-left:pl-3 before:absolute before:top-0 before:right-0 before:left-[3.75rem] before:h-px before:bg-border first:before:hidden"
    >
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup="dialog"
        // Padding at both ends keeps the focus ring off the circle and the words
        className="-ml-2 -mr-1 pl-2 pr-2 ticks-left:-ml-1 ticks-left:-mr-2 ticks-left:pl-1 ticks-left:pr-2 flex min-w-0 flex-1 items-center gap-3 self-stretch rounded-lg py-2 text-left outline-none transition-opacity duration-150 focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-inset active:opacity-60"
      >
        <AssigneeMark person={chore.assignee} />
        <span className="min-w-0 flex-1">
          <span
            id={nameId}
            className={cn(
              "line-clamp-3 text-[1.0625rem] leading-snug wrap-break-word",
              nameWeight(chore, soon, settling),
            )}
          >
            <span className="tick-label" data-done={chore.done || undefined}>
              {chore.name}
            </span>
          </span>
          {sub.length > 0 && <SubLine id={subId} parts={sub} />}
        </span>
        <span className="sr-only">
          {chore.assignee ? `Assigned to ${chore.assignee.name}` : "For anyone"}
        </span>
      </button>
      <span className="relative grid size-11 shrink-0 place-items-center">
        <Checkbox
          aria-label={`Mark ${chore.name} done${unsynced ? ", not synced yet" : ""}`}
          aria-describedby={sub.length > 0 ? subId : undefined}
          checked={chore.done || Boolean(justDone)}
          onCheckedChange={(checked) => (checked ? onComplete() : onUndo())}
          variant="done"
          // An edge either way, so the control is clear of the card (3:1) in both themes
          className={cn(
            "border-[1.5px] border-area-fg after:-inset-[5px]",
            soon &&
              "border-line-strong bg-transparent text-line-strong data-checked:border-primary dark:bg-transparent",
          )}
        />
        <TickMark doneBy={chore.done ? doneBy : undefined} unsynced={unsynced} />
      </span>
    </li>
  );
}

/** Lighter for a chore that isn't due yet or is done; one just ticked stays as it was a moment */
function nameWeight(chore: Chore, soon: boolean, settling: boolean): string {
  return soon || (chore.done && !settling) ? "font-[480]" : "font-[680]";
}

/**
 * Who did it, tucked against the done tick; while the done is only saved on this phone, its
 * waiting shape. A repeating chore is open again for next time, but its done hasn't gone yet.
 */
function TickMark({
  doneBy,
  unsynced,
}: {
  doneBy: { name: string } | null | undefined;
  unsynced: boolean;
}) {
  if (doneBy) {
    return (
      <MemberMark
        name={doneBy.name}
        waiting={unsynced}
        className={unsynced ? undefined : "bottom-px left-px"}
      />
    );
  }
  return unsynced ? <MemberMark waiting /> : null;
}

/**
 * The second line's parts. When it's due (red when late), or for a done chore who did it, then
 * whether it's once or how it repeats; the dashed circle says it's for anyone. A just-done row's line is only about what just
 * happened.
 */
function choreSubParts(
  chore: Chore,
  { today, viewerId, backShown }: { today: string; viewerId: string; backShown: boolean },
  justDone: { dueOn: string | null } | undefined,
): ReactNode[] {
  if (justDone) {
    // Ticked here a moment ago: when it comes round again (the dot on the tick says who)
    return [
      <span key="done" className="truncate font-[650] text-area-fg">
        Done
        {justDone.dueOn &&
          ` · next due ${midSentence(rowDueLabel(justDone.dueOn, today) ?? "today")}`}
      </span>,
    ];
  }
  if (chore.done) {
    return [...donePart(chore, today, viewerId), ...repeatPart(chore)];
  }
  const held = chore.held && heldPart(chore, today, viewerId);
  const sub: ReactNode[] = held ? (backShown ? [] : [held.shown]) : duePart(chore, today);
  if (!chore.repeat) sub.push(<span key="once">Once</span>);
  const parts = [...sub, ...repeatPart(chore)];
  // Under a heading with the day it comes back, the row only tells screen readers
  if (held && backShown) {
    const [first, ...rest] = parts;
    return [
      <span key="held" className="inline-flex items-center gap-1">
        {held.spoken}
        {first}
      </span>,
      ...rest,
    ];
  }
  return parts;
}

function donePart(chore: Chore, today: string, viewerId: string): ReactNode[] {
  if (!chore.lastCompletion) return [];
  const doneBy = chore.lastCompletion.completedBy;
  return [
    <span key="done" className="truncate">
      Done {doneBy && `by ${youOrFirstName(doneBy, viewerId, { midSentence: true })}`}{" "}
      {pastDateLabel(chore.lastCompletion.completedOn, today)}
    </span>,
  ];
}

function duePart(chore: Chore, today: string): ReactNode[] {
  const due = chore.dueOn ? rowDueLabel(chore.dueOn, today) : null;
  if (!chore.dueOn || !due) return [];
  const overdue = daysBetween(today, chore.dueOn) < 0;
  return [
    <span key="due" className={cn("tabular-nums", overdue && "font-[650] text-destructive")}>
      {due}
    </span>,
  ];
}

/**
 * Held while people are away (GLOSSARY.md: Held): a suitcase and the day it comes back, and what
 * screen readers hear in their place, whose return it waits for and that day. The chore's sheet
 * says it in full.
 */
function heldPart(
  chore: Chore,
  today: string,
  viewerId: string,
): { shown: ReactNode; spoken: ReactNode } {
  const back = chore.dueOn ? (rowDueLabel(chore.dueOn, today) ?? "Today") : null;
  const spoken = (
    <span key="spoken" className="sr-only">
      {heldUntil(chore, viewerId)}
      {back && `, due ${onDay(back)}`}:
    </span>
  );
  const shown = (
    <span key="held" className="inline-flex items-center gap-1 tabular-nums">
      <SuitcaseRollingIcon
        aria-hidden
        weight="bold"
        className="size-[15px] shrink-0 text-area-fg"
      />
      {spoken}
      <span aria-hidden>{back ? `Back ${midSentence(back)}` : "Waiting"}</span>
    </span>
  );
  return { shown, spoken };
}

function repeatPart(chore: Chore): ReactNode[] {
  if (!chore.repeat) return [];
  return [
    <span key="repeat" className="flex min-w-0 items-center gap-1">
      <RepeatIcon aria-hidden weight="bold" className="size-[15px] shrink-0" />
      <span className="truncate">{repeatLabel(chore.repeat)}</span>
    </span>,
  ];
}

/** The parts of the second line, with a small dot between each */
function SubLine({ id, parts }: { id: string; parts: ReactNode[] }) {
  return (
    <span
      id={id}
      className="mt-[3px] flex items-center gap-1.5 overflow-hidden text-sm whitespace-nowrap text-muted-foreground"
    >
      {parts.flatMap((part, index) =>
        index === 0
          ? [part]
          : [
              <span
                key={`sep-${index}`}
                aria-hidden
                className="size-[3px] shrink-0 rounded-full bg-current opacity-60"
              />,
              part,
            ],
      )}
    </span>
  );
}
