import { useRef, useState } from "react";
import { flushSync } from "react-dom";

import { BasketIcon, CheckCircleIcon } from "@/components/icons.ts";
import { Button } from "@/components/ui/button";

import { alreadyText, type AlreadyOn } from "../already-on.ts";
import { lastListFirst, sendTarget } from "../last-list.ts";

export type ShoppingList = { id: string; name: string };

/** Most short amounts spelled out, so the foot stays small under the meal */
const MAX_SHORT = 2;

/** A sheet's foot under a scrolling body: always in reach, clear of the phone's home indicator */
export const SHEET_FOOT =
  "shrink-0 border-t border-border px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]";

/**
 * Sends a meal's ingredients to the list this device sent to last, in one tap, with Change for
 * another list. The first time, with several lists, it asks which. When a list has them all
 * already it says so instead, with the other lists a tap away.
 */
export function SendFooter({
  lists,
  past,
  already,
  onSend,
}: {
  lists: readonly ShoppingList[];
  /** A lunch gone by: sending is still there, but quieter */
  past: boolean;
  already: AlreadyOn | null;
  onSend: (list: ShoppingList) => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const listsRef = useRef<HTMLDivElement>(null);
  const target = sendTarget(lists);
  const choices = lastListFirst(lists).filter(
    // What's in the cart can go back on the same list, to buy it again
    ({ id }) => id !== already?.list.id || already.inCart !== "none",
  );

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
          {choices.map((list) => (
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

  if (already) {
    const more = already.short.length - MAX_SHORT;
    return (
      <div className={SHEET_FOOT}>
        <div className="flex min-h-12 items-center gap-3">
          <CheckCircleIcon aria-hidden weight="fill" className="size-6 shrink-0 text-area-fg" />
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 font-[650] break-words">{alreadyText(already)}</p>
            {already.short.slice(0, MAX_SHORT).map((text, index) => (
              <p
                key={`${index}-${text}`}
                className="text-[0.8125rem] break-words text-muted-foreground"
              >
                {text}
              </p>
            ))}
            {more > 0 && (
              <p className="text-[0.8125rem] text-muted-foreground">And {more} more to check</p>
            )}
          </div>
          {choices.length > 0 && (
            <Button variant="ghost" size="xl" className="shrink-0" onClick={choose}>
              {already.inCart === "none" ? "Another list" : "Send again"}
            </Button>
          )}
        </div>
      </div>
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
