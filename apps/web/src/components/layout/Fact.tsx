import type { ReactNode } from "react";

import { cn } from "cn";

/** One thing a sheet says about what it shows, in a tile inside a <dl>: "Due", "Today" */
export function Fact({
  label,
  wide = false,
  children,
}: {
  label: string;
  /** A row of its own, for a longer value */
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cn("min-w-0 rounded-2xl bg-muted px-3.5 py-2.5", wide && "col-span-full")}>
      <dt className="text-xs font-[650] text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 line-clamp-2 text-[1.0625rem] leading-snug wrap-break-word font-[750]">
        {children}
      </dd>
    </div>
  );
}
