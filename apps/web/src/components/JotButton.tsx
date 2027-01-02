import type { ComponentProps } from "react";

import { PlusIcon } from "@/components/icons.ts";
import { cn } from "cn";

export function JotButton({
  label,
  shortLabel = label,
  unfinished = null,
  className,
  ...props
}: ComponentProps<"button"> & {
  label: string;
  shortLabel?: string;
  unfinished?: string | null;
}) {
  return (
    <button
      type="button"
      aria-label={unfinished ? undefined : label}
      aria-haspopup="dialog"
      className={cn(
        "group/jot flex h-[52px] w-full items-center gap-2 rounded-[22px] bg-dock-field pr-4 pl-1.5 text-left outline-none transition-[scale,background-color] duration-150 ease-(--ease-out) focus-visible:ring-3 focus-visible:ring-ring/80 active:scale-[0.985] motion-reduce:active:scale-100 lg:bg-muted",
        className,
      )}
      {...props}
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-[14px] bg-primary text-primary-foreground transition-transform duration-150 ease-(--ease-out) group-active/jot:scale-[0.92] motion-reduce:group-active/jot:scale-100">
        <PlusIcon weight="bold" className="size-[22px]" />
      </span>
      {unfinished ? (
        <>
          <span className="min-w-0 truncate text-[1.0625rem] font-[650]">{unfinished}</span>{" "}
          <span className="ml-auto shrink-0 text-sm text-muted-foreground">Not added yet</span>
        </>
      ) : (
        <span className="min-w-0 flex-1 truncate text-[1.0625rem] text-muted-foreground">
          <span className="[@media(width<19rem)]:hidden">{label}</span>
          <span className="hidden [@media(width<19rem)]:inline">{shortLabel}</span>
        </span>
      )}
    </button>
  );
}
