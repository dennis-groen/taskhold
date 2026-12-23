import { useLocation } from "@tanstack/react-router";

import { pageShape, type PageShape } from "@/lib/page-shape.ts";
import { cn } from "cn";

/**
 * Shown while a page's data loads (the router's pending component): the page's slab in its area's
 * colour, exactly as tall as the real one so nothing moves when it arrives, and rows breathing
 */
export function PageSkeleton() {
  // Compiled memoising would weigh more in the first load than what it saves here
  "use no memo";
  const path = useLocation({ select: (location) => location.pathname });
  return (
    // Household and its settings are as wide as this on a desktop once they're here
    <output
      aria-label="Loading"
      data-wide-page={path.startsWith("/household") || undefined}
      className="block"
    >
      <SkeletonSlab shape={pageShape(path)} />
      <div className="mt-8 motion-safe:animate-[skeleton-breathe_1.6s_ease-in-out_infinite]">
        <div className="h-4 w-28 rounded-md bg-foreground/6" />
        <div className="card-group mt-3 divide-y divide-border">
          {["w-[62%]", "w-[45%]", "w-[70%]", "w-[38%]"].map((width) => (
            <div key={width} className="flex h-15 items-center gap-3.5 px-4">
              <span className="size-6 shrink-0 rounded-full bg-foreground/7" />
              <span className={cn("h-3.5 rounded-md bg-foreground/7", width)} />
            </div>
          ))}
        </div>
      </div>
    </output>
  );
}

/** As tall as AreaHeader with its counts and scene, or as CompactHeader (components/layout) */
export function SkeletonSlab({ shape }: { shape: PageShape }) {
  "use no memo";
  if (shape.slab === "none") return null;
  const compact = shape.slab === "compact";
  return (
    <div
      aria-hidden
      data-skeleton
      className={cn(
        "-mx-4 overflow-clip bg-area pt-[env(safe-area-inset-top)] text-area-on sm:-mx-6 lg:mx-0",
        compact ? "rounded-b-[22px] lg:rounded-[22px]" : "rounded-b-[28px] lg:rounded-[28px]",
      )}
    >
      {compact ? (
        <div className={shape.counts ? "h-[5.375rem]" : "h-[3.25rem]"} />
      ) : (
        <>
          <div className="text-title flex min-h-[3.375rem] items-end px-5 pt-1.5 lg:min-h-[4.25rem] lg:pt-5">
            {shape.title}
          </div>
          <div className="h-12" />
          <div className="aspect-[360/84] max-w-[440px]" />
        </>
      )}
    </div>
  );
}
