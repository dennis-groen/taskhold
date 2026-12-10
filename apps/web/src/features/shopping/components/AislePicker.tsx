import { useId, useLayoutEffect, useRef, useState } from "react";

import { CaretDownIcon } from "@/components/icons.ts";
import { Fold } from "@/components/layout/Fold.tsx";
import { cn } from "cn";

import { CATEGORIES, type Category } from "../categories.ts";
import { CATEGORY_ICONS } from "../category-icons.ts";

/**
 * The aisle an item goes in, in the edit sheet. Shows the aisle its name points to (or where the
 * household moved it); tapping opens every aisle to pick from, with the name's own aisle marked
 * Usual, so a move is easy to take back. Picking one closes it again.
 */
export function AislePicker({
  aisle,
  usual,
  note,
  onPick,
}: {
  /** The aisle it's in now, or the one just picked */
  aisle: Category;
  /** Where its name alone puts it */
  usual: Category;
  /** A line under the field: what a pick will do, or that the household moved it */
  note: string | null;
  onPick: (aisle: Category) => void;
}) {
  const ids = { label: useId(), now: useId(), options: useId(), note: useId() };
  // Arrow keys move the pick along without closing, so the keyboard can keep going; a tap closes
  const byArrow = useRef(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const groupRef = useRef<HTMLFieldSetElement>(null);
  const [open, setOpen] = useState(false);
  const AisleIcon = CATEGORY_ICONS[aisle];

  // Opening brings the choices into view and puts focus on the one picked now
  useLayoutEffect(() => {
    if (!open) return;
    const group = groupRef.current;
    group?.querySelector<HTMLElement>("input:checked")?.focus({ preventScroll: true });
    group?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [open]);

  function close() {
    setOpen(false);
    toggleRef.current?.focus({ preventScroll: true });
  }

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
        aria-describedby={note ? ids.note : undefined}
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

      {/* Above the choices, so it's in view while deciding; read out when a pick changes it */}
      <p
        id={ids.note}
        aria-live="polite"
        className={cn("text-[0.8125rem] text-muted-foreground", !note && "sr-only")}
      >
        {note}
      </p>

      <Fold open={open} speed="fast">
        <fieldset ref={groupRef} id={ids.options} className="scroll-mb-24 pt-1 pb-0.5">
          <legend className="sr-only">Aisle</legend>
          <div className="grid grid-cols-2 gap-1.5">
            {CATEGORIES.map((option) => {
              const OptionIcon = CATEGORY_ICONS[option];
              const current = option === aisle;
              return (
                <label
                  key={option}
                  className={cn(
                    "flex h-12 cursor-pointer items-center gap-2 rounded-xl px-2.5 text-sm font-semibold transition-colors duration-150 ease-(--ease-out) has-focus-visible:ring-3 has-focus-visible:ring-ring/80 has-focus-visible:ring-inset",
                    current
                      ? "bg-area-tint text-area-fg ring-1 ring-area-fg/50 ring-inset"
                      : "bg-muted/60 hover:bg-muted active:bg-muted",
                  )}
                >
                  <input
                    type="radio"
                    name={ids.options}
                    value={option}
                    checked={current}
                    onKeyDown={(event) => {
                      byArrow.current = event.key.startsWith("Arrow");
                    }}
                    onChange={() => onPick(option)}
                    // Every pick ends in a click, the aisle already chosen too ("keep it"): a tap
                    // or Space closes, an arrow key doesn't
                    onClick={() => {
                      if (!byArrow.current) close();
                      byArrow.current = false;
                    }}
                    className="sr-only"
                  />
                  <OptionIcon aria-hidden weight="bold" className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{option}</span>
                  {option === usual && (
                    <span className="shrink-0 text-[0.6875rem] font-semibold text-muted-foreground">
                      Usual
                    </span>
                  )}
                </label>
              );
            })}
          </div>
        </fieldset>
      </Fold>
    </div>
  );
}
