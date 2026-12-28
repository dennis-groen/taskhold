import { useState } from "react";

import { MinusIcon, PlusIcon } from "@/components/icons.ts";
import { everyFrom } from "@/lib/repeat-and-due.ts";

// At its limit a button keeps focus and does nothing: a disabled one would drop focus behind the sheet
const STEP =
  "grid size-11 place-items-center rounded-[12px] outline-none focus-visible:ring-3 focus-visible:ring-ring/80 active:scale-[0.92] aria-disabled:opacity-40 motion-reduce:active:scale-100";

/** "[−] 2 [+]": tapped a step at a time, or typed for a number that's far off */
export function EveryStepper({
  value,
  max,
  unit,
  onChange,
}: {
  value: number;
  max: number;
  /** For screen readers: "Every how many weeks", "Fewer weeks" */
  unit: "day" | "week" | "month";
  onChange: (value: number) => void;
}) {
  // What's being typed, which may be empty or too many on the way to a number that counts
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <span className="flex h-12 shrink-0 items-center rounded-[14px] bg-muted px-0.5 text-foreground">
      <button
        type="button"
        aria-label={`Fewer ${unit}s`}
        aria-disabled={value <= 1}
        onClick={() => value > 1 && onChange(value - 1)}
        className={STEP}
      >
        <MinusIcon weight="bold" className="size-5" />
      </button>
      <input
        aria-label={`Every how many ${unit}s`}
        inputMode="numeric"
        autoComplete="off"
        value={typed ?? String(value)}
        onFocus={(event) => event.target.select()}
        onChange={(event) => {
          setTyped(event.target.value);
          const every = everyFrom(event.target.value, max);
          if (every !== null) onChange(every);
        }}
        onBlur={() => setTyped(null)}
        className="h-11 w-11 rounded-[10px] bg-transparent text-center text-xl font-[800] tabular-nums outline-none [font-stretch:125%] focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-inset"
      />
      <button
        type="button"
        aria-label={`More ${unit}s`}
        aria-disabled={value >= max}
        onClick={() => value < max && onChange(value + 1)}
        className={STEP}
      >
        <PlusIcon weight="bold" className="size-5" />
      </button>
    </span>
  );
}
