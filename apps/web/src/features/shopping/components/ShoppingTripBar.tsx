import { BasketIcon } from "@/components/icons.ts";
import { Button } from "@/components/ui/button";
import { firstName, type PersonSummary } from "@/lib/shared-with.ts";

import { useWakeLock } from "@/lib/use-wake-lock.ts";

import { useShoppingTrip } from "../shopping.hooks.ts";
import type { ShoppingTrip } from "../shopping.api.ts";
import { timeOut } from "../shopping-trip.ts";

/**
 * Under the list's header: the button that lets the household know you're off to the shop (it
 * asks "Out shopping?" once you start ticking). Starting needs a connection (see useShoppingTrip).
 * While it's your trip the screen stays on, and what housemates added since you left is a tap away.
 */
export function ShoppingTripBar({
  listId,
  viewer,
  newCount,
  allTicked,
  hasHousemates,
}: {
  listId: string;
  viewer: PersonSummary;
  /** Someone else is in the household, so there's somebody to tell */
  hasHousemates: boolean;
  /** Items still to get that others added after you left (newSinceTrip), marked New on the list */
  newCount: number;
  /** Everything on the list is ticked, so "Done shopping" below finishes the trip */
  allTicked: boolean;
}) {
  const { trip, mine, asks, start, end, starting, online } = useShoppingTrip(
    listId,
    viewer,
    hasHousemates,
  );

  if (!trip) {
    return (
      <div className="px-1 pt-3">
        {/* Ticking with nobody out usually means you're in the shop and forgot to say: the
            button asks, in the area's soft tint so it doesn't read as a second header */}
        <Button
          variant={asks ? "soft" : "secondary"}
          size="lg"
          className="min-h-11 w-full transition-colors duration-300 motion-reduce:transition-none"
          disabled={!online || starting}
          onClick={() => void start()}
        >
          <BasketIcon aria-hidden weight={asks ? "bold" : "regular"} />
          {asks ? "Out shopping? Let everyone know" : "I'm going shopping"}
        </Button>
        {/* The label changing isn't read out by itself */}
        <output className="sr-only">
          {asks ? "Out shopping? You can let everyone know at the top." : ""}
        </output>
        {!online && (
          <p className="pt-1.5 text-center text-[0.8125rem] text-muted-foreground">
            Connect to let everyone know
          </p>
        )}
      </div>
    );
  }

  // A housemate's trip is in the list's bar (HousemateOut)
  return mine ? (
    <MyTrip newCount={newCount} allTicked={allTicked} onEnd={() => void end()} />
  ) : null;
}

/** In the list's bar while a housemate is out for it: "Noor is out shopping · 12 min" */
export function HousemateOut({ trip }: { trip: ShoppingTrip }) {
  const name = firstName(trip.shopper?.name ?? "Someone");
  const gone = timeOut(trip, Temporal.Now.instant());
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <BasketIcon aria-hidden weight="bold" className="size-4 shrink-0" />
      <span className="sr-only">
        {name} is out shopping, {gone.spoken}
      </span>
      <span aria-hidden className="truncate">
        {name} is out shopping
      </span>
      <span aria-hidden className="shrink-0">
        · {gone.short}
      </span>
    </span>
  );
}

/**
 * Your own trip: what's new since you left (a tap brings each into view in turn), and "End trip"
 * for leaving the shop with things still on the list. The screen stays on until everything's ticked.
 */
function MyTrip({
  newCount,
  allTicked,
  onEnd,
}: {
  newCount: number;
  allTicked: boolean;
  onEnd: () => void;
}) {
  const screenOn = useWakeLock(!allTicked);
  // What screen readers hear as it changes. Not the screen lock: the browser lets it go each time
  // the phone locks and it's taken again on return, which would be read out on every unlock.
  const news = newCount > 0 ? `${newCount} new since you left` : allTicked ? "All ticked" : "";

  return (
    <div className="flex items-center gap-3 px-1 pt-3">
      <span
        aria-hidden
        className="grid size-9 shrink-0 place-items-center rounded-[12px] bg-area-tint text-area-fg"
      >
        <BasketIcon weight="bold" className="size-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[0.9375rem] font-semibold">You&apos;re out shopping</p>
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
          <p aria-hidden className="min-h-5 truncate text-[0.8125rem] text-muted-foreground">
            {news || (screenOn ? "Screen stays on while you shop" : "Tick things off as you go")}
          </p>
        )}
      </div>
      <Button variant="ghost" size="sm" className="min-h-11 shrink-0" onClick={onEnd}>
        End trip
      </Button>
    </div>
  );
}

/** The New row the link brought into view last, so the next tap moves on from it */
let lastShown: HTMLElement | null = null;
/** Each row's pending end of its glow, so a quick second tap's glow isn't cut short */
const glowEnds = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();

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
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  row.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
  clearTimeout(glowEnds.get(row));
  row.dataset.flash = "";
  glowEnds.set(
    row,
    setTimeout(() => delete row.dataset.flash, 1_200),
  );
}
