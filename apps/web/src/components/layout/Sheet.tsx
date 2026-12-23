import type { ComponentProps, ReactNode } from "react";

import { cn } from "cn";

import { CaretLeftIcon, XIcon, type Icon } from "@/components/icons.ts";
import { Drawer, DrawerClose, DrawerContent, DrawerHeader } from "@/components/ui/drawer";
import { openedHow } from "@/lib/form-focus.ts";
import { useMediaQuery } from "@/lib/use-media-query.ts";

/**
 * A sheet: from the bottom on phones and tablets, and a panel down the right side on wide screens,
 * so the page it's about stays in view beside it. Takes what `Drawer` takes, with a `SheetContent`
 * inside. A sheet on a sheet is a `Sheet` in the first one's content, and stacks the same way.
 */
export function Sheet(props: Omit<ComponentProps<typeof Drawer>, "swipeDirection">) {
  const panel = useMediaQuery("(width >= 64rem)");
  // The bar to drag is for a thumb; a panel has its ✕ and Escape
  return (
    <Drawer
      {...props}
      swipeDirection={panel ? "right" : "down"}
      showSwipeHandle={!panel && props.showSwipeHandle}
    />
  );
}

/** What's in a `Sheet`: at the bottom as wide as a page at most, or a 440px panel, full height */
export function SheetContent({
  className,
  initialFocus,
  ...props
}: ComponentProps<typeof DrawerContent>) {
  return (
    <DrawerContent
      className={cn(
        "data-[swipe-direction=down]:mx-auto data-[swipe-direction=down]:max-w-[640px]",
        // max-h-none: a sheet's own height limit is for the bottom one
        "data-[swipe-direction=right]:max-h-none data-[swipe-direction=right]:w-[27.5rem] data-[swipe-direction=right]:rounded-l-[1.75rem] data-[swipe-direction=right]:border-l-0 data-[swipe-direction=right]:shadow-raised data-[swipe-direction=right]:duration-300 data-[swipe-direction=right]:data-ending-style:duration-300",
        className,
      )}
      initialFocus={
        typeof initialFocus === "function"
          ? (openedBy) => initialFocus(openedHow(openedBy))
          : initialFocus
      }
      {...props}
    />
  );
}

/** A sheet's visible title area, lined up with its body */
export function SheetHeader({ className, ...props }: ComponentProps<typeof DrawerHeader>) {
  return <DrawerHeader className={cn("px-5 pt-5 text-left", className)} {...props} />;
}

/**
 * Classes for a sheet's body (a div or a form): side padding that lines up with the header, and
 * room at the bottom for the phone's home indicator. Add `overflow-y-auto` and the like next to it.
 */
export const SHEET_BODY = "px-5 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]";

/**
 * The small line at the top of a sheet that says what it's about ("Groceries · Dairy & Eggs",
 * "Chore · shared"), with a ✕ to close it and room for a button or two before that.
 */
export function SheetEyebrow({
  icon: EyebrowIcon,
  children,
  actions,
  back = false,
}: {
  icon: Icon;
  children: ReactNode;
  /** Buttons before the ✕, e.g. a pencil to edit */
  actions?: ReactNode;
  /** On a sheet stacked on another: a ‹ at the start, back to the one under it, instead of the ✕ */
  back?: boolean;
}) {
  return (
    <div className={cn("flex items-center gap-1 pt-3 pr-3", back ? "pl-2" : "pl-5")}>
      {back && (
        <DrawerClose aria-label="Back" className={SHEET_ICON_BUTTON}>
          <CaretLeftIcon weight="bold" className="size-5" />
        </DrawerClose>
      )}
      <p className="flex min-w-0 flex-1 items-center gap-1.5 text-[0.8125rem] font-[650] text-muted-foreground">
        <EyebrowIcon aria-hidden weight="bold" className="size-4 shrink-0 text-area-fg" />
        <span className="truncate">{children}</span>
      </p>
      {actions}
      {!back && (
        <DrawerClose aria-label="Close" className={SHEET_ICON_BUTTON}>
          <XIcon weight="bold" className="size-5" />
        </DrawerClose>
      )}
    </div>
  );
}

/** A round grey button at the top of a sheet: ✕, or a pencil */
export const SHEET_ICON_BUTTON =
  "grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-[background-color,scale] duration-150 ease-(--ease-out) hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/80 active:scale-[0.92] active:bg-muted motion-reduce:active:scale-100";
