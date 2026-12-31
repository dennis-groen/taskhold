import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import type { PersonSummary } from "@taskhold/core/lib/shared-with.ts";

import { openBuyAgainSheet } from "@taskhold/core/features/shopping/buy-again-sheet.ts";
import { afterPaint } from "../buy-again-sheet.hooks.ts";
import { BuyAgainBody } from "./BuyAgainSheet.tsx";

const inUse = () =>
  document.querySelector("[data-buy-again-panel]:is(:hover, :has(:focus-visible))") !== null;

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
    const { catalog, openCount } = opening.view();
    if (catalog.total === 0 && openCount === 0) opening.showOtherLists(true);
    return opening;
  });
  const panelRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const panel = panelRef.current;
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
