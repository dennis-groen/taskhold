import { useId, type ReactNode } from "react";

import { LockIcon, NoteIcon } from "@/components/icons.ts";
import { MemberMark } from "@/components/MemberMark.tsx";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "cn";

import type { TodayTask } from "@taskhold/core/features/today/today-board.ts";

export function TodayRow({
  task,
  settling = false,
  unsynced = false,
  onTick,
  onUntick,
  onOpen,
}: {
  task: TodayTask;
  settling?: boolean;
  unsynced?: boolean;
  onTick: () => void;
  onUntick: () => void;
  onOpen: () => void;
}) {
  const detailId = useId();
  const quiet = task.group === "coming" || task.group === "done";

  return (
    <li
      data-item-id={task.id}
      data-settling={settling ? (task.done ? "checked" : "open") : undefined}
      className="relative flex min-h-15 items-stretch overflow-hidden ticks-left:flex-row-reverse before:pointer-events-none before:absolute before:top-0 before:right-0 before:left-4 before:h-px before:bg-border first:before:hidden ticks-left:before:left-15"
    >
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup="dialog"
        className="min-w-0 flex-1 rounded-lg py-2 pr-1 pl-4 text-left outline-none transition-opacity duration-150 focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-inset active:opacity-60 ticks-left:pr-4 ticks-left:pl-0"
      >
        <span
          className={cn(
            "line-clamp-3 text-[1.0625rem] leading-snug wrap-break-word",
            quiet ? "font-[480]" : "font-[680]",
          )}
        >
          <span className="tick-label" data-done={task.done || undefined}>
            {task.name}
          </span>
        </span>
        <Detail id={detailId} task={task} />
      </button>
      <span className="relative grid w-15 shrink-0 place-items-center">
        <Checkbox
          aria-label={`Mark ${task.name} done${unsynced ? ", not synced yet" : ""}`}
          aria-describedby={detailId}
          checked={task.done}
          onCheckedChange={(checked) => (checked ? onTick() : onUntick())}
          variant={task.kind === "chore" ? "ring" : "box"}
          className={task.group === "coming" ? "border-line-strong" : undefined}
        />
        {unsynced && <MemberMark waiting className="bottom-3 left-3" />}
      </span>
    </li>
  );
}

function Detail({ id, task }: { id: string; task: TodayTask }) {
  const late = task.group === "overdue" && !task.done;
  return (
    <span
      id={id}
      className="mt-0.5 -ml-[15px] flex flex-wrap items-center text-sm leading-snug text-muted-foreground [clip-path:inset(0_0_0_15px)]"
    >
      {task.when && (
        <Part className={cn("whitespace-nowrap", late && "font-[650] text-destructive")}>
          {task.when}
        </Part>
      )}
      {task.doneBy && <Part>Done by {task.doneBy}</Part>}
      {task.nextDue && <Part>{task.nextDue}</Part>}
      <Part className="flex items-center gap-1">
        {task.kind === "todo" && (
          <LockIcon aria-hidden weight="bold" className="size-3.5 shrink-0" />
        )}
        {task.whose}
        {task.hasNotes && task.group !== "done" && (
          <>
            <NoteIcon aria-hidden weight="bold" className="ml-0.5 size-[15px] shrink-0" />
            <span className="sr-only">, has notes</span>
          </>
        )}
      </Part>
    </span>
  );
}

function Part({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        "relative pl-[15px] before:absolute before:top-[calc(50%-1.5px)] before:left-1.5 before:size-[3px] before:rounded-full before:bg-muted-foreground before:opacity-60",
        className,
      )}
    >
      {children}
    </span>
  );
}
