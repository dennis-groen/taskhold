import type { ReactNode } from "react";

import { cn } from "cn";

export function Fold({
  open,
  speed,
  className,
  children,
}: {
  open: boolean;
  speed: "fast" | "slow";
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "grid transition-[grid-template-rows,opacity,margin] motion-reduce:transition-none",
        speed === "fast" ? "duration-200 ease-(--ease-out)" : "duration-240 ease-(--ease-in-out)",
        open ? "grid-rows-[1fr] opacity-100" : "pointer-events-none grid-rows-[0fr] opacity-0",
        className,
      )}
    >
      <div className="min-h-0 overflow-hidden" inert={!open}>
        {children}
      </div>
    </div>
  );
}
