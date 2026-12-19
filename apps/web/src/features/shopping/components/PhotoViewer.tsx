import { useState } from "react";

import { CloudSlashIcon, WarningCircleIcon, XIcon } from "@/components/icons.ts";
import { Drawer, DrawerClose, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { Spinner } from "@/components/ui/spinner";

import type { ShoppingItem } from "../shopping.api.ts";
import { useItemPhoto } from "../shopping.hooks.ts";

type Photographed = Pick<ShoppingItem, "name" | "quantity" | "photoId">;

/**
 * An item's photo, full screen on a dark ground, with its name and amount under it so the phone
 * can be held up next to the shelf. ✕, Escape, or swiping down closes it. It shows from the device
 * when the photo is kept there, so it opens in a shop without signal.
 */
export function PhotoViewer({
  item,
  onClose,
}: {
  /** The item whose photo to show; null keeps it closed */
  item: Photographed | null;
  onClose: () => void;
}) {
  // Keeps showing the photo while it slides away
  const [shown, setShown] = useState(item);
  if (item !== null && item !== shown) setShown(item);

  return (
    <Drawer
      open={item !== null}
      onOpenChange={(open) => !open && onClose()}
      showSwipeHandle={false}
    >
      <DrawerContent className="bg-viewer text-viewer-foreground [--drawer-bleed-background:var(--viewer-bg)] [--drawer-content-height:100dvh] data-[swipe-axis=y]:[--drawer-content-max-height:100dvh] data-[swipe-direction=down]:rounded-none">
        {shown?.photoId && <PhotoView item={{ ...shown, photoId: shown.photoId }} />}
      </DrawerContent>
    </Drawer>
  );
}

function PhotoView({ item }: { item: Photographed & { photoId: string } }) {
  const { url, missing } = useItemPhoto(item.photoId);
  return (
    <div className="flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="flex shrink-0 justify-end px-2 pt-2">
        <DrawerClose
          aria-label="Close"
          className="grid size-11 place-items-center rounded-full bg-white/10 outline-none transition-[background-color,scale] duration-150 ease-(--ease-out) focus-visible:ring-3 focus-visible:ring-white/80 active:scale-[0.92] active:bg-white/20 motion-reduce:active:scale-100"
        >
          <XIcon weight="bold" className="size-5" />
        </DrawerClose>
      </div>
      <div className="grid min-h-0 flex-1 place-items-center px-2 py-3">
        {url ? (
          <img
            src={url}
            alt={item.name}
            className="max-h-full max-w-full rounded-xl object-contain transition-opacity duration-200 ease-(--ease-out) starting:opacity-0"
          />
        ) : missing ? (
          <NotOnThisPhone />
        ) : (
          <Spinner className="size-6 text-viewer-foreground/70" />
        )}
      </div>
      <DrawerTitle className="shrink-0 px-5 pt-1 text-center text-viewer-foreground">
        <span className="block truncate text-xl font-[750] tracking-[-0.01em] [font-stretch:110%]">
          {item.name}
        </span>
        {item.quantity && (
          <span className="mt-0.5 block text-base font-semibold text-viewer-foreground/70 tabular-nums [font-stretch:100%]">
            {item.quantity}
          </span>
        )}
      </DrawerTitle>
    </div>
  );
}

/** Never kept here and the API can't be reached (or the photo is gone) */
function NotOnThisPhone() {
  const offline = typeof navigator !== "undefined" && !navigator.onLine;
  const Icon = offline ? CloudSlashIcon : WarningCircleIcon;
  return (
    <p className="flex max-w-64 flex-col items-center gap-3 text-center text-[0.9375rem] text-viewer-foreground/75">
      <Icon aria-hidden weight="duotone" className="size-10" />
      {offline
        ? "This photo isn't on this phone yet. It loads when you're back online."
        : "Couldn't load this photo."}
    </p>
  );
}
