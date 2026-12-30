import type { ReactNode } from "react";

import { cn } from "cn";

export function TwoColumns({ main, side }: { main: ReactNode; side?: ReactNode }) {
  const two = Boolean(side);
  return (
    <div
      data-wide-page={two || undefined}
      className={cn(two && "xl:grid xl:grid-cols-2 xl:items-start xl:gap-x-4")}
    >
      <div className="min-w-0">{main}</div>
      {two && <div className="min-w-0 xl:self-stretch">{side}</div>}
    </div>
  );
}
