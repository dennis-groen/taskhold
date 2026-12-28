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

/** In the main button's place once there's nothing left to mark: "Done today" */
export function MainActionDone({ title, detail }: { title: string; detail: string | null }) {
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
