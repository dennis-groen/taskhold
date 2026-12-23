import type { Ref } from "react";

import { longestWordEms } from "@/lib/title-width.ts";

/**
 * The big title on a slab, as wide as the space it's given. A long word ("Featherstonehaugh")
 * steps the title down, to 24px at the least, so it stays in one piece; only one that doesn't fit
 * even then breaks.
 */
export function SlabTitle({ title, ref }: { title: string; ref?: Ref<HTMLHeadingElement> }) {
  "use no memo";
  return (
    <h1 ref={ref} className="@container min-w-0 flex-1 outline-none">
      <span
        className="text-title block break-words"
        style={{ fontSize: `clamp(1.5rem, ${100 / longestWordEms(title)}cqw, 2.5rem)` }}
      >
        {title}
      </span>
    </h1>
  );
}
