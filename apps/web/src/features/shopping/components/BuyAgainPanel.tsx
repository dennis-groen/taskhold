import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";

import type { PersonSummary } from "@/lib/shared-with.ts";

import { openBuyAgainSheet } from "../buy-again-sheet.ts";
import { BuyAgainBody } from "./BuyAgainSheet.tsx";

const inUse = () =>
  document.querySelector("[data-buy-again-panel]:is(:hover, :focus-within)") !== null;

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
  const bodyRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  return (
    <section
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
