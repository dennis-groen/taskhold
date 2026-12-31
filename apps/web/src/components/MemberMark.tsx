import { toneFor } from "@taskhold/core/lib/member-tone.ts";
import { cn } from "cn";

export function MemberMark({
  name,
  waiting = false,
  className,
}: {
  name?: string;
  waiting?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      data-tone={name === undefined ? undefined : toneFor(name)}
      className={cn(
        "pointer-events-none absolute bottom-[7px] left-[7px] grid size-3 place-items-center rounded-full bg-(--tone-bg,var(--color-background)) ring-2 ring-background transition-[scale,opacity] delay-100 duration-200 ease-(--ease-out) starting:scale-50 starting:opacity-0 motion-reduce:transition-none",
        waiting &&
          "bottom-[5px] left-[5px] size-3.5 shadow-[inset_0_0_0_1.5px_var(--color-foreground)]",
        className,
      )}
    >
      {waiting && (
        <svg viewBox="0 0 14 14" className="size-3.5 text-(--tone-fg,var(--color-foreground))">
          <path
            d="M7 3.6V7l2 1.4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      )}
    </span>
  );
}
