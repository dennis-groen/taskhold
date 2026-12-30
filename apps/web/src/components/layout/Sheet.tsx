import type { ComponentProps, ReactNode } from "react";

import { cn } from "cn";

import { CaretLeftIcon, XIcon, type Icon } from "@/components/icons.ts";
import { Drawer, DrawerClose, DrawerContent, DrawerHeader } from "@/components/ui/drawer";
import { openedHow } from "@/lib/form-focus.ts";
import { useMediaQuery } from "@/lib/use-media-query.ts";

export function Sheet(props: Omit<ComponentProps<typeof Drawer>, "swipeDirection">) {
  const panel = useMediaQuery("(width >= 64rem)");
  return (
    <Drawer
      {...props}
      swipeDirection={panel ? "right" : "down"}
      showSwipeHandle={!panel && props.showSwipeHandle}
    />
  );
}

export function SheetContent({
  className,
  initialFocus,
  ...props
}: ComponentProps<typeof DrawerContent>) {
  return (
    <DrawerContent
      className={cn(
        "data-[swipe-direction=down]:mx-auto data-[swipe-direction=down]:max-w-[640px]",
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

export function SheetHeader({ className, ...props }: ComponentProps<typeof DrawerHeader>) {
  return <DrawerHeader className={cn("px-5 pt-5 text-left", className)} {...props} />;
}

export const SHEET_BODY = "px-5 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]";

export function SheetEyebrow({
  icon: EyebrowIcon,
  children,
  actions,
  back = false,
}: {
  icon: Icon;
  children: ReactNode;
  actions?: ReactNode;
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

export const SHEET_ICON_BUTTON =
  "grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-[background-color,scale] duration-150 ease-(--ease-out) hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/80 active:scale-[0.92] active:bg-muted motion-reduce:active:scale-100";
