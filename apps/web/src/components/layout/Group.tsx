import type { ReactNode } from "react";

import { cn } from "cn";

export function Group({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("card-group divide-y divide-border", className)}>{children}</div>;
}

export function GroupHeading({
  id,
  children,
  count,
  tone = "plain",
  action,
  className,
}: {
  id?: string;
  children: ReactNode;
  count?: ReactNode;
  tone?: "plain" | "alert";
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
