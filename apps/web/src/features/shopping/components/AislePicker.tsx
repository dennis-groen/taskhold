import { useId, useRef, useState } from "react";

import { CaretDownIcon } from "@/components/icons.ts";
import { Fold } from "@/components/layout/Fold.tsx";
import { cn } from "cn";

import { CATEGORIES, type Category } from "../categories.ts";
import { CATEGORY_ICONS } from "../category-icons.ts";

/**
 * The aisle an item goes in, in the edit sheet. Shows the aisle its name points to (or where the
 * household moved it); tapping opens every aisle to pick from. Picking one closes it again.
 */
export function AislePicker({
  aisle,
  moved,
  name,
  onPick,
}: {
  /** The aisle it's in now, or the one just picked */
  aisle: Category;
  /** Picked here, and not where it is now: says it holds for the name everywhere */
  moved: boolean;
  /** The item's name as typed, for the note under it */
  name: string;
  onPick: (aisle: Category) => void;
}) {
  const ids = { label: useId(), now: useId(), options: useId() };
  const toggleRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const AisleIcon = CATEGORY_ICONS[aisle];

  return (
    <div className="flex flex-col gap-2">
      <span id={ids.label} className="text-sm leading-none font-medium select-none">
        Aisle
      </span>
      <button
        ref={toggleRef}
        type="button"
        aria-expanded={open}
        aria-controls={ids.options}
        aria-labelledby={`${ids.label} ${ids.now}`}
        onClick={() => setOpen(!open)}
        className="flex h-14 items-center gap-3 rounded-2xl bg-muted px-3 text-left outline-none transition-colors duration-150 ease-(--ease-out) hover:bg-muted/70 focus-visible:ring-3 focus-visible:ring-ring/80"
      >
        <span
          aria-hidden
          className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-area-tint text-area-fg"
        >
          <AisleIcon weight="bold" className="size-4" />
        </span>
        <span id={ids.now} className="min-w-0 flex-1 truncate text-[1.0625rem] font-semibold">
          {aisle}
        </span>
        <span className="flex shrink-0 items-center gap-1 text-[0.8125rem] font-semibold text-area-fg">
          {open ? "Close" : "Change"}
          <CaretDownIcon
            aria-hidden
            weight="bold"
            className={cn(
              "size-3.5 transition-transform duration-200 ease-(--ease-out) motion-reduce:transition-none",
              open && "rotate-180",
            )}
          />
        </span>
      </button>

      <Fold open={open} speed="fast">
        <ul id={ids.options} aria-label="Aisles" className="grid grid-cols-2 gap-1.5 pt-1 pb-0.5">
          {CATEGORIES.map((option) => {
            const OptionIcon = CATEGORY_ICONS[option];
            const current = option === aisle;
            return (
              <li key={option}>
                <button
                  type="button"
                  aria-pressed={current}
                  onClick={() => {
                    onPick(option);
                    setOpen(false);
                    toggleRef.current?.focus({ preventScroll: true });
                  }}
                  className={cn(
                    "flex h-12 w-full items-center gap-2 rounded-xl px-2.5 text-left text-sm font-semibold outline-none transition-colors duration-150 ease-(--ease-out) focus-visible:ring-3 focus-visible:ring-ring/80 focus-visible:ring-inset",
                    current
                      ? "bg-area-tint text-area-fg ring-1 ring-area-fg/30 ring-inset"
                      : "bg-muted/60 hover:bg-muted active:bg-muted",
                  )}
                >
                  <OptionIcon aria-hidden weight="bold" className="size-4 shrink-0" />
                  <span className="min-w-0 truncate">{option}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </Fold>

      {moved && (
        <p className="text-[0.8125rem] text-muted-foreground">
          {name || "It"} goes in {aisle} on every list from now on, for everyone.
        </p>
      )}
    </div>
  );
}
