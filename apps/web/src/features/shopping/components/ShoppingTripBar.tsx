import { useEffect, useRef, type ReactNode, type RefObject } from "react";

import { BasketIcon } from "@/components/icons.ts";
import { Button } from "@/components/ui/button";
import type { PersonSummary } from "@/lib/shared-with.ts";

import { useWakeLock } from "@/lib/use-wake-lock.ts";

import { useShoppingTrip } from "../shopping-trip.hooks.ts";
import { showRow } from "../show-row.ts";
import type { Aisles } from "../aisles.ts";
import type { ShoppingItem } from "../shopping.api.ts";
import { joinLabel } from "../shopping-trip.ts";
import { LastSeenLines } from "./LastSeenLines.tsx";

/**
 * Under the list's header: the button that lets the household know you're off to the shop, or that
 * joins whoever is out already. Both stand out once you start ticking, and need a connection (see
 * useShoppingTrip). While you're out the screen stays on, what housemates added since you left is a
 * tap away, and it says where the others on the trip were last seen.
 */
export function ShoppingTripBar({
  listId,
  viewer,
  newCount,
  allTicked,
  hasHousemates,
  items,
  aisles,
  leftNote,
  barRef,
}: {
  listId: string;
  viewer: PersonSummary;
  /** Someone else is in the household, so there's somebody to tell */
  hasHousemates: boolean;
  /** Everything on the list; with nothing on it there's nothing to go shopping for */
  items: readonly ShoppingItem[];
  aisles: Aisles;
  /** Items still to get that others added after you left (newSinceTrip), marked New on the list */
  newCount: number;
  /** Everything on the list is ticked, so "Done shopping" below finishes the trip */
  allTicked: boolean;
  /** Who just left the trip, in words */
  leftNote: string | null;
  /** The bar, so the page can tell when it has scrolled away */
  barRef: RefObject<HTMLDivElement | null>;
}) {
  const { mine, others, asks, start, end, starting, online } = useShoppingTrip(
    listId,
    viewer,
    hasHousemates,
  );

  const tapped = useFocusAcrossTap(mine, barRef);
  const goOut = async () => {
    if (starting || !online) return;
    tapped(true);
    const out = await start();
    if (!out) tapped(false);
  };

  const leave = async () => {
    tapped(true);
    // Back on the trip when it fails, so the bar takes the focus back too
    if (!(await end())) tapped(true);
  };

  if (mine) {
    return (
      <div ref={barRef}>
        <MyTrip
          newCount={newCount}
          allTicked={allTicked}
          accompanied={others.length > 0}
          leftNote={leftNote}
          onEnd={() => void leave()}
        >
          {others.length > 0 && <LastSeenLines others={others} items={items} aisles={aisles} />}
        </MyTrip>
      </div>
    );
  }
  const joining = others.length > 0;
  if (items.length === 0 && !joining) return null;

  const says = joining ? joinLabel(others) : "I'm going shopping";
  return (
    <div ref={barRef} className="px-1 pt-3">
      {/* Ticking without being on a trip usually means you're in the shop and forgot to say: the
          button asks, in the area's soft tint so it doesn't read as a second header */}
      <Button
        variant={asks ? "soft" : "secondary"}
        size="lg"
        // From three people up it counts them, but two long names can still need a second line
        className="h-auto min-h-11 w-full py-1.5 whitespace-normal transition-colors duration-300 aria-disabled:opacity-50 motion-reduce:transition-none"
        // Not `disabled`, which couldn't take focus when you leave without a connection
        aria-disabled={starting || !online || undefined}
        data-trip-focus="home"
        onClick={() => void goOut()}
      >
        <BasketIcon aria-hidden weight={asks ? "bold" : "regular"} />
        {asks && !joining ? "Out shopping? Let everyone know" : says}
      </Button>
      {/* The label changing isn't read out by itself */}
      <output className="sr-only">{asks ? askedAloud(joining, says) : ""}</output>
      {!online && (
        <p className="pt-1.5 text-center text-[0.8125rem] text-muted-foreground">
          {joining ? `Connect to ${says.replace("Join", "join")}` : "Connect to let everyone know"}
        </p>
      )}
    </div>
  );
}

function askedAloud(joining: boolean, says: string): string {
  return joining
    ? `Out shopping too? You can tap ${says} at the top.`
    : "Out shopping? You can let everyone know at the top.";
}

/**
 * Going out and leaving swap the button for the bar and back, which would drop focus: after your
 * own tap it goes to what took the place of the control you tapped
 */
function useFocusAcrossTap(mine: boolean, barRef: RefObject<HTMLDivElement | null>) {
  const wasTapped = useRef(false);
  useEffect(() => {
    if (!wasTapped.current) return;
    wasTapped.current = false;
    // Gone on to something else while it was on its way
    if (document.activeElement !== document.body) return;
    const target = mine ? "out" : "home";
    barRef.current
      ?.querySelector<HTMLElement>(`[data-trip-focus=${target}]`)
      ?.focus({ preventScroll: true });
  }, [mine, barRef]);
  return (now: boolean) => {
    wasTapped.current = now;
  };
}

/**
 * Your own trip: what's new since you left (a tap brings each into view in turn), and "End trip"
 * for leaving the shop with things still on the list. The screen stays on until everything's ticked.
 * With others out, their lines take the place of the hint about it, so the list keeps its room.
 */
function MyTrip({
  newCount,
  allTicked,
  accompanied,
  leftNote,
  onEnd,
  children,
}: {
  newCount: number;
  allTicked: boolean;
  /** Someone else is on the trip */
  accompanied: boolean;
  /** Who just left the trip, in words */
  leftNote: string | null;
  onEnd: () => void;
  /** Where the others were last seen */
  children: ReactNode;
}) {
  const screenOn = useWakeLock(!allTicked);
  // What screen readers hear as it changes. Not the screen lock: the browser lets it go each time
  // the phone locks and it's taken again on return, which would be read out on every unlock.
  const news = newCount > 0 ? `${newCount} new since you left` : allTicked ? "All ticked" : "";

  const hint = screenOn ? "Screen stays on while you shop" : "Tick things off as you go";

  return (
    <div className="px-1 pt-3">
      {/* With large text the button goes under the words */}
      <div className="flex flex-wrap items-center gap-x-3">
        <span
          aria-hidden
          className="grid size-9 shrink-0 place-items-center rounded-[12px] bg-area-tint text-area-fg"
        >
          <BasketIcon weight="bold" className="size-[18px]" />
        </span>
        <div className="min-w-0 flex-1 basis-36">
          <p
            tabIndex={-1}
            data-trip-focus="out"
            className="text-[0.9375rem] font-semibold outline-none"
          >
            You&apos;re out shopping
          </p>
          <output className="sr-only">{news}</output>
          {newCount > 0 ? (
            // Not inside an overflow box, which would clip its 44px of tap height to the line's
            <button
              type="button"
              aria-label={
                newCount === 1 ? "Show the new item" : `Show the next of ${newCount} new items`
              }
              onClick={showNextNew}
              className="relative -mx-1 -my-3 block max-w-full truncate rounded-md px-1 py-3 text-left text-[0.8125rem] leading-5 font-semibold text-area-fg underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/80"
            >
              {news}
            </button>
          ) : (
            (news || leftNote || !accompanied) && (
              <p aria-hidden className="min-h-5 text-[0.8125rem] text-muted-foreground">
                {leftNote ?? (news || hint)}
              </p>
            )
          )}
          {newCount > 0 && leftNote && (
            <p aria-hidden className="text-[0.8125rem] leading-5 text-muted-foreground">
              {leftNote}
            </p>
          )}
        </div>
        {/* Its words end where the times below do. With others out it's only you who goes. */}
        <Button
          variant="ghost"
          size="sm"
          className="-mr-3 ml-auto min-h-11 shrink-0"
          onClick={onEnd}
        >
          {accompanied ? "Leave trip" : "End trip"}
        </Button>
      </div>
      {children}
    </div>
  );
}

/** The New row the link brought into view last, so the next tap moves on from it */
let lastShown: HTMLElement | null = null;

/**
 * Brings the next item marked New into view, in list order, back to the first after the last. It
 * glows for a moment, so the eye finds it.
 */
function showNextNew() {
  const rows = [...document.querySelectorAll<HTMLElement>("li[data-new]")];
  const after = lastShown ? rows.indexOf(lastShown) : -1;
  const row = rows[after + 1] ?? rows[0];
  if (!row) return;
  lastShown = row;
  showRow(row);
}
