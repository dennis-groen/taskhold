import { CheckIcon } from "@/components/icons.ts";
import { Button } from "@/components/ui/button";

/** A chore's or to-do's sheet's main button, with what it leads to under its name: "Mark done" */
export function MainAction({
  title,
  sub,
  onClick,
}: {
  title: string;
  /** "Next due Fri 1 Jan" */
  sub: string | null;
  onClick: () => void;
}) {
  return (
    <Button
      size="xl"
      className="h-auto min-h-16 w-full flex-col gap-0 rounded-2xl py-2.5"
      onClick={onClick}
    >
      <span className="flex items-center gap-2 text-[1.0625rem] font-[750]">
        <CheckIcon weight="bold" aria-hidden className="size-5" />
        {title}
      </span>
      {sub && <span className="text-[0.8125rem] font-medium opacity-80">{sub}</span>}
    </Button>
  );
}

/**
 * In the main button's place once there's nothing left to mark: "Done today". With `onUndo`, it's a
 * row with Undo at its end.
 */
export function MainActionDone({
  title,
  detail,
  onUndo,
}: {
  title: string;
  detail: string | null;
  onUndo?: () => void;
}) {
  if (onUndo) {
    return (
      <div className="flex min-h-16 flex-wrap items-center gap-3 rounded-2xl bg-area-tint py-2.5 pr-3 pl-4">
        <CheckIcon weight="bold" aria-hidden className="size-5 shrink-0 text-area-fg" />
        <span className="min-w-[6rem] flex-1">
          <span className="block font-[750] text-area-fg">{title}</span>
          <span className="block text-[0.8125rem] text-muted-foreground tabular-nums">
            {detail}
          </span>
        </span>
        <UndoButton onClick={onUndo} />
      </div>
    );
  }
  return (
    <div className="flex min-h-16 flex-col items-center justify-center rounded-2xl bg-area-tint px-4 py-2.5 text-center">
      <span className="flex items-center gap-2 font-[750] text-area-fg">
        <CheckIcon weight="bold" aria-hidden className="size-5" />
        {title}
      </span>
      {detail && <span className="text-[0.8125rem] text-muted-foreground">{detail}</span>}
    </div>
  );
}

/** Takes back a tick or skip, at the end of the line that says when it was made */
export function UndoButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="outline"
      size="sm"
      // A little more than sm's 44px: the row can sit on a fraction of a pixel, which costs the hit
      // area its edge (pnpm screenshots --tap-targets)
      className="after:-inset-y-2"
      onClick={onClick}
    >
      Undo
    </Button>
  );
}
