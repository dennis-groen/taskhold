import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import type { PersonSummary } from "@/lib/shared-with.ts";

import { openBuyAgainSheet } from "../buy-again-sheet.ts";
import { afterPaint } from "../buy-again-sheet.hooks.ts";
import { BuyAgainBody } from "./BuyAgainSheet.tsx";

// A click leaves its focus behind, so only focus from the keyboard or in the filter counts
const inUse = () =>
  document.querySelector("[data-buy-again-panel]:is(:hover, :has(:focus-visible))") !== null;

/**
 * Buy again beside an open list on a wide screen (`useBuyAgainBeside`), where the sheet would cover
 * it. No row moves under the pointer or the focus; the rest of the time it follows the list, so
 * what's ticked there leaves Running low.
 */
export function BuyAgainPanel({
  listId,
  listName,
  viewer,
}: {
  listId: string;
  listName: string;
  viewer: PersonSummary;
}) {
  const queryClient = useQueryClient();
  const [sheet] = useState(() => {
    const opening = openBuyAgainSheet(queryClient, { listId, listName, viewer, inUse });
    // A new list starts from the household's other lists, as the launchpad does on a phone
    const { catalog, openCount } = opening.view();
    if (catalog.total === 0 && openCount === 0) opening.showOtherLists(true);
    return opening;
  });
  const panelRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const panel = panelRef.current;
    // Once the browser has moved :hover and focus on
    const left = () => afterPaint(sheet.leave);
    panel?.addEventListener("pointerleave", left);
    panel?.addEventListener("focusout", left);
    return () => {
      panel?.removeEventListener("pointerleave", left);
      panel?.removeEventListener("focusout", left);
    };
  }, [sheet]);

  return (
    <section
      ref={panelRef}
      data-buy-again-panel
      aria-labelledby="buy-again-panel"
      // From under the header to into the fade over the add bar
      className="sticky top-[calc(var(--compact-header-bottom,0px)+0.5rem)] -mx-4 mt-2 flex h-[calc(100dvh-var(--compact-header-bottom,0px)-7rem)] flex-col"
    >
      <BuyAgainBody
        panel
        sheet={sheet}
        viewerId={viewer.id}
        bodyRef={bodyRef}
        searchRef={searchRef}
      />
    </section>
  );
}
