import type { ReactNode } from "react";

import { cn } from "cn";

/**
 * A page's content in two columns where the window has room (1280px and up), on a page as wide as
 * both need: what matters now in `main`, the rest in `side`. Below that, and with no `side`, it's
 * one column on the usual narrow page. `main` always comes first, for Tab and screen readers.
 *
 * Put it straight under the page's header, once per page:
 *
 *   <AreaHeader title="Chores" />
 *   <TwoColumns main={<DueNow />} side={upcoming.length > 0 && <Upcoming />} />
 *
 * Decide which column a thing goes in from the thing itself, never from how tall a column is, so
 * nothing jumps across as rows are ticked off. The columns don't clip or transform, so `sticky`
 * works inside them.
 */
export function TwoColumns({ main, side }: { main: ReactNode; side?: ReactNode }) {
  const two = Boolean(side);
  return (
    // data-wide-page widens the page, its header and the header's folded bar (--page-max). The same
    // elements with and without a side, so rows in `main` keep their state as it comes and goes.
    <div
      data-wide-page={two || undefined}
      className={cn(two && "xl:grid xl:grid-cols-2 xl:items-start xl:gap-x-4")}
    >
      <div className="min-w-0">{main}</div>
      {/* As tall as the row, so something in it can stick while `main` scrolls */}
      {two && <div className="min-w-0 xl:self-stretch">{side}</div>}
    </div>
  );
}
