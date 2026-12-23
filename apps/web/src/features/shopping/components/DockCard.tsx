import type { ReactNode } from "react";

import { cn } from "cn";

/** The card over the dock's field: what's typed, what's there already, or what was just added */
export function DockCard({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      data-dock-card
      className={cn(
        "mb-1.5 mx-1 rounded-[18px] bg-card px-3.5 py-2.5 text-sm shadow-[0_1px_0_var(--dock-line)] transition-[opacity,translate] duration-200 ease-(--ease-out) starting:translate-y-1 starting:opacity-0 motion-reduce:transition-none",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** At a page's foot, room to scroll it clear of the card while that's up */
export function DockCardRoom() {
  return <div aria-hidden className="hidden h-28 [:root:has([data-dock-card])_&]:block" />;
}
