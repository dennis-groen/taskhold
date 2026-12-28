import { Button } from "@/components/ui/button";
import type { OtherAction } from "@/lib/sheet-words.ts";

/**
 * A chore's or to-do's sheet's second choices, each with what it does under its name ("Skip this
 * time", "Next due Fri 1 Jan"), and a line on how they differ. Side by side while they fit.
 */
export function OtherActions({
  others,
  explainer,
  onPick,
}: {
  others: readonly OtherAction[];
  explainer: string | null;
  onPick: (action: OtherAction["action"]) => void;
}) {
  if (others.length === 0) return null;
  return (
    <>
      <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-2">
        {others.map(({ action, title, sub }) => (
          <Button
            key={action}
            variant="secondary"
            onClick={() => onPick(action)}
            className="h-auto min-h-14 min-w-0 shrink flex-col gap-0 rounded-2xl px-2 py-2 whitespace-normal"
          >
            <span className="text-[0.9375rem] font-[700]">{title}</span>
            <span className="text-xs font-medium text-muted-foreground">{sub}</span>
          </Button>
        ))}
      </div>
      {explainer && (
        <p className="mt-2 px-1 text-[0.8125rem] text-pretty text-muted-foreground">{explainer}</p>
      )}
    </>
  );
}
