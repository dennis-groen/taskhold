import type { ReactNode } from "react";

import { cn } from "cn";

/** Rows on a card, divided by hairlines: the same surface as an open list's aisles */
export function Group({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("card-group divide-y divide-border", className)}>{children}</div>;
}

/**
 * The heading above a group, with how many it holds or what can be done with it at the end of the
 * line. Both sit beside the heading, not in it, so screen readers' list of headings stays names.
 */
export function GroupHeading({
  id,
  children,
  count,
  tone = "plain",
  action,
  className,
}: {
  /** For the section it names (`aria-labelledby`) */
  id?: string;
  children: ReactNode;
  /** How many, or how many are left: 3, "1 left", "All done" */
  count?: ReactNode;
  /** `alert` for what's overdue */
  tone?: "plain" | "alert";
  /** A quiet button at the end, like Clear done */
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3 px-1 pt-6 pb-1", className)}>
      <h2
        id={id}
        className={cn(
          "flex min-w-0 items-center gap-1.5 text-sm leading-5 font-[750]",
          tone === "alert" && "text-destructive",
        )}
      >
        {children}
      </h2>
      {count !== undefined && (
        <span className="shrink-0 text-[0.8125rem] font-semibold text-muted-foreground tabular-nums">
          {count}
        </span>
      )}
      {action}
    </div>
  );
}
