import type { ReactNode } from "react";

import { cn } from "cn";

export function Fact({
  label,
  wide = false,
  children,
}: {
  label: string;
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
