import { useEffect, useRef, type ReactNode, type RefObject } from "react";

import { BasketIcon } from "@/components/icons.ts";
import { Button } from "@/components/ui/button";
import type { PersonSummary } from "@taskhold/core/lib/shared-with.ts";

import { useWakeLock } from "@/lib/use-wake-lock.ts";

import { useShoppingTrip } from "@taskhold/core/features/shopping/shopping-trip.hooks.ts";
import { showRow } from "../show-row.ts";
import type { Aisles } from "@taskhold/core/features/shopping/aisles.ts";
import type { ShoppingItem } from "@taskhold/core/features/shopping/shopping.api.ts";
import { joinLabel } from "@taskhold/core/features/shopping/shopping-trip.ts";
import { LastSeenLines } from "./LastSeenLines.tsx";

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
  hasHousemates: boolean;
  items: readonly ShoppingItem[];
  aisles: Aisles;
  newCount: number;
  allTicked: boolean;
  leftNote: string | null;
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
      <Button
        variant={asks ? "soft" : "secondary"}
        size="lg"
        className="h-auto min-h-11 w-full py-1.5 whitespace-normal transition-colors duration-300 aria-disabled:opacity-50 motion-reduce:transition-none"
        aria-disabled={starting || !online || undefined}
        data-trip-focus="home"
        onClick={() => void goOut()}
      >
        <BasketIcon aria-hidden weight={asks ? "bold" : "regular"} />
        {asks && !joining ? "Out shopping? Let everyone know" : says}
      </Button>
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

function useFocusAcrossTap(mine: boolean, barRef: RefObject<HTMLDivElement | null>) {
  const wasTapped = useRef(false);
  useEffect(() => {
    if (!wasTapped.current) return;
    wasTapped.current = false;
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
  accompanied: boolean;
  leftNote: string | null;
  onEnd: () => void;
  children: ReactNode;
}) {
  const screenOn = useWakeLock(!allTicked);
  const news = newCount > 0 ? `${newCount} new since you left` : allTicked ? "All ticked" : "";

  const hint = screenOn ? "Screen stays on while you shop" : "Tick things off as you go";

  return (
    <div className="px-1 pt-3">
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

let lastShown: HTMLElement | null = null;

function showNextNew() {
  const rows = [...document.querySelectorAll<HTMLElement>("li[data-new]")];
  const after = lastShown ? rows.indexOf(lastShown) : -1;
  const row = rows[after + 1] ?? rows[0];
  if (!row) return;
  lastShown = row;
  showRow(row);
}
