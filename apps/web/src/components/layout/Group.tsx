import type { ReactNode } from "react";

import { cn } from "cn";

/** Rows on a card, divided by hairlines: the same surface as an open list's aisles */
export function Group({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("card-group divide-y divide-border", className)}>{children}</div>;
}

/** The heading above a group */
export function GroupHeading({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h2
      className={cn(
        "flex items-center gap-1.5 px-1 pt-6 pb-1 text-sm leading-5 font-[750]",
        className,
      )}
    >
      {children}
    </h2>
  );
}
