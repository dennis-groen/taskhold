import { useRef, useState } from "react";
import { flushSync } from "react-dom";

import { BasketIcon } from "@/components/icons.ts";
import { Button } from "@/components/ui/button";

import { lastListFirst, sendTarget } from "../last-list.ts";

export type ShoppingList = { id: string; name: string };

/** A sheet's foot under a scrolling body: always in reach, clear of the phone's home indicator */
export const SHEET_FOOT =
  "shrink-0 border-t border-border px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]";

/**
 * Sends a meal's ingredients to the list this device sent to last, in one tap, with Change for
 * another list. The first time, with several lists, it asks which.
 */
export function SendFooter({
  lists,
  past,
  onSend,
}: {
  lists: readonly ShoppingList[];
  /** A lunch gone by: sending is still there, but quieter */
  past: boolean;
  onSend: (list: ShoppingList) => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const listsRef = useRef<HTMLDivElement>(null);
  const target = sendTarget(lists);

  function choose() {
    // The button goes away, so focus moves to the first list
    flushSync(() => setChoosing(true));
    listsRef.current?.querySelector("button")?.focus();
  }

  if (choosing) {
    return (
      <fieldset className={SHEET_FOOT}>
        <legend className="sr-only">Which list?</legend>
        <p aria-hidden className="mb-2 text-sm font-[750]">
          Which list?
        </p>
        <div ref={listsRef} className="flex max-h-40 flex-wrap gap-2 overflow-y-auto">
          {lastListFirst(lists).map((list) => (
            <Button
              key={list.id}
              variant="chip"
              className="max-w-full"
              onClick={() => onSend(list)}
            >
              <span className="truncate">{list.name}</span>
            </Button>
          ))}
        </div>
      </fieldset>
    );
  }

  return (
    <div className={SHEET_FOOT}>
      <div className="flex gap-2">
        <Button
          variant={past ? "outline" : "default"}
          size="xl"
          className="min-w-0 flex-1"
          onClick={() => (target ? onSend(target) : choose())}
        >
          <BasketIcon aria-hidden weight="bold" />
          <span className="truncate">Send to {target ? target.name : "list"}</span>
        </Button>
        {target && lists.length > 1 && (
          <Button variant="ghost" size="xl" onClick={choose}>
            Change
            <span className="sr-only"> list</span>
          </Button>
        )}
      </div>
    </div>
  );
}
