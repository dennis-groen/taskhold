import { useId } from "react";

import { RepeatIcon } from "@/components/icons.ts";
import { MemberMark } from "@/components/MemberMark.tsx";
import { Checkbox } from "@/components/ui/checkbox";
import { midSentence, rowDueLabel } from "@/lib/dates.ts";
import { repeatLabel } from "@/lib/repeat-rules.ts";
import { cn } from "cn";

import { todoDue } from "../todo-board.ts";
import type { Todo } from "../todos.api.ts";

/**
 * One to-do: the square box on the right ticks it off (square, as it's yours alone); tapping the
 * rest opens it. When it's due, how it repeats and the first line of its notes show under the name.
 */
export function TodoRow({
  todo,
  today,
  settling = false,
  unsynced = false,
  nextDueOn = null,
  onDone,
  onOpen,
}: {
  todo: Todo;
  today: string;
  /** Just ticked or unticked here, and held in place for a moment (lib/settling.ts) */
  settling?: boolean;
  /** Ticked or unticked on this phone and still waiting to sync: its box says so */
  unsynced?: boolean;
  /** A repeating to-do ticked here a moment ago: when it's due next, which the row says */
  nextDueOn?: string | null;
  onDone: (done: boolean) => void;
  onOpen: () => void;
}) {
  const nameId = useId();
  const detailId = useId();
  const { row: due, late: overdue } = todoDue(todo, today);
  const note = firstNoteLine(todo.notes);
  const oneLine = !note && due === null && !todo.repeat;

  return (
    <li
      data-settling={settling ? (todo.done ? "checked" : "open") : undefined}
      className={cn(
        "relative flex items-center gap-1 pr-[11px] pl-5 ticks-left:flex-row-reverse ticks-left:pr-5 ticks-left:pl-[11px] before:absolute before:top-0 before:right-0 before:left-5 before:h-px before:bg-border first:before:hidden",
        oneLine ? "min-h-14" : "min-h-16",
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup="dialog"
        // Padding at both ends keeps the focus ring off the words
        className="-ml-2 -mr-1 pl-2 pr-2 ticks-left:-ml-1 ticks-left:-mr-2 ticks-left:pl-1 ticks-left:pr-2 min-w-0 flex-1 self-stretch rounded-lg py-2 text-left outline-none transition-opacity duration-150 focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-inset active:opacity-60"
      >
        <span
          id={nameId}
          className="line-clamp-3 text-[1.0625rem] leading-snug font-[550] wrap-break-word"
        >
          <span className="tick-label" data-done={todo.done || undefined}>
            {todo.name}
          </span>
          {unsynced && <span className="sr-only">, not synced yet</span>}
        </span>
        {!oneLine && (
          <span
            id={detailId}
            className="mt-[3px] flex items-center gap-1.5 text-sm whitespace-nowrap text-muted-foreground"
          >
            <TodoDetail
              todo={todo}
              note={note}
              due={due}
              overdue={overdue}
              next={nextDueOn && rowDueLabel(nextDueOn, today)}
            />
          </span>
        )}
      </button>
      <span className="relative grid size-11 shrink-0 place-items-center">
        <Checkbox
          aria-labelledby={nameId}
          aria-describedby={oneLine ? undefined : detailId}
          checked={todo.done}
          onCheckedChange={(checked) => onDone(checked)}
          variant="square"
        />
        {unsynced && <MemberMark waiting />}
      </span>
    </li>
  );
}

/** The first line of its notes that says something */
function firstNoteLine(notes: string | null): string | undefined {
  return notes?.split("\n").find((line) => line.trim() !== "");
}

/**
 * The line under the name, as a chore's reads: when it's due (red when it's late), how it repeats,
 * then the note, which gives way first
 */
function TodoDetail({
  todo,
  note,
  due,
  overdue,
  next,
}: {
  todo: Todo;
  note: string | undefined;
  due: string | null;
  overdue: boolean;
  /** Just ticked, and due again then: the only thing the line says */
  next: string | null;
}) {
  if (next) {
    return (
      <span className="truncate font-[650] text-area-fg">Done · next due {midSentence(next)}</span>
    );
  }
  return (
    <>
      {due !== null && (
        <span className={cn("tabular-nums", overdue && "font-[650] text-destructive")}>{due}</span>
      )}
      {due !== null && todo.repeat && <Dot />}
      {todo.repeat && (
        <span className="flex min-w-0 items-center gap-1">
          <RepeatIcon aria-hidden weight="bold" className="size-[15px] shrink-0" />
          <span className="truncate">{repeatLabel(todo.repeat)}</span>
        </span>
      )}
      {(due !== null || todo.repeat) && note && <Dot />}
      {note && <span className="min-w-0 shrink-[99] truncate">{note}</span>}
    </>
  );
}

function Dot() {
  return <span aria-hidden className="size-[3px] shrink-0 rounded-full bg-current opacity-60" />;
}
