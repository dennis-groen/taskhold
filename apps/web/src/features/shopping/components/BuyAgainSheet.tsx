import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";

import { ClockCounterClockwiseIcon } from "@/components/icons.ts";
import { Sheet, SheetContent, SheetEyebrow } from "@/components/layout/Sheet.tsx";
import { Button } from "@/components/ui/button";
import { DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import type { PersonSummary } from "@taskhold/core/lib/shared-with.ts";
import { useKeyboardOffset } from "@/lib/use-keyboard-offset.ts";
import { cn } from "cn";

import {
  openBuyAgainSheet,
  type BuyAgainSheetOpening,
  type SheetEffect,
} from "@taskhold/core/features/shopping/buy-again-sheet.ts";
import { afterPaint, useBuyAgainSheet, useTimedValue } from "../buy-again-sheet.hooks.ts";
import { BuyAgainCatalog } from "./BuyAgainCatalog.tsx";
import { BuyAgainFooter } from "./BuyAgainFooter.tsx";
import { BuyAgainQuickAddCard } from "./BuyAgainQuickAddCard.tsx";
import { BuyAgainSearchBar } from "./BuyAgainSearchBar.tsx";

export function BuyAgainSheet({
  open,
  onOpenChange,
  listId,
  listName,
  viewer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listId: string;
  listName: string;
  viewer: PersonSummary;
}) {
  const queryClient = useQueryClient();
  const bodyRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const openSheet = () => openBuyAgainSheet(queryClient, { listId, listName, viewer });
  const [opening, setOpening] = useState(() => ({
    mounted: open,
    id: open ? 1 : 0,
    wasOpen: open,
    sheet: open ? openSheet() : null,
  }));
  if (open && (!opening.wasOpen || opening.sheet?.listId !== listId)) {
    setOpening({ mounted: true, id: opening.id + 1, wasOpen: true, sheet: openSheet() });
  } else if (!open && opening.wasOpen) {
    setOpening((prev) => ({ ...prev, wasOpen: false }));
  }

  const keyboard = useKeyboardOffset(opening.mounted);

  const sheetStyle: (CSSProperties & Record<`--${string}`, string>) | undefined = keyboard
    ? {
        "--kb": `${keyboard.offset}px`,
        "--drawer-content-max-height": `${keyboard.available}px`,
      }
    : undefined;

  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen, eventDetails) => {
        if (
          !nextOpen &&
          eventDetails.reason === "outside-press" &&
          eventDetails.event.target instanceof Element &&
          eventDetails.event.target.closest("[data-sonner-toaster]")
        ) {
          eventDetails.cancel();
          return;
        }
        if (!nextOpen) opening.sheet?.close();
        onOpenChange(nextOpen);
      }}
      onOpenChangeComplete={(nextOpen) => {
        if (!nextOpen) setOpening((prev) => ({ ...prev, mounted: false }));
      }}
    >
      <SheetContent
        initialFocus={(type) => (type === "touch" ? bodyRef.current : searchRef.current)}
        style={sheetStyle}
        className="bg-canvas transition-[transform,height,opacity,filter,bottom,max-height] after:bg-canvas [--drawer-content-max-height:min(86dvh,46rem)] data-[swipe-direction=down]:bottom-(--kb,0px) motion-reduce:transition-[transform,height,opacity,filter]"
      >
        {opening.mounted && opening.sheet && (
          <BuyAgainBody
            key={opening.id}
            sheet={opening.sheet}
            viewerId={viewer.id}
            keyboardUp={keyboard !== null}
            bodyRef={bodyRef}
            searchRef={searchRef}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

export function BuyAgainBody({
  sheet,
  viewerId,
  panel = false,
  keyboardUp = false,
  bodyRef,
  searchRef,
}: {
  sheet: BuyAgainSheetOpening;
  viewerId: string;
  panel?: boolean;
  keyboardUp?: boolean;
  bodyRef: RefObject<HTMLDivElement | null>;
  searchRef: RefObject<HTMLInputElement | null>;
}) {
  const [ready, setReady] = useState(false);
  const hinted = useTimedValue<string>(1_500);
  const typingHint = useTimedValue<string>(2_500);
  const fresh = useTimedValue<string>(1_400);
  const [announcement, setAnnouncement] = useState("");
  const undoBarRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [lockedSheet, setLockedSheet] = useState<{ height: number; top: number } | null>(null);
  const [touchTyping, setTouchTyping] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  function rowElement(key: string): HTMLElement | null {
    return bodyRef.current?.querySelector(`[data-row-key="${CSS.escape(key)}"]`) ?? null;
  }

  function rescueFocusFrom(element: Element | null | undefined) {
    if (element?.contains(document.activeElement)) bodyRef.current?.focus({ preventScroll: true });
  }

  function onEffect(effect: SheetEffect) {
    switch (effect.kind) {
      case "announce":
        setAnnouncement("");
        afterPaint(() => setAnnouncement(effect.message));
        break;
      case "focus-row": {
        const selector = effect.control === "undo" ? "button" : 'button[aria-label^="Hide"]';
        afterPaint(() => rowElement(effect.key)?.querySelector<HTMLElement>(selector)?.focus());
        break;
      }
      case "rescue-focus":
        rescueFocusFrom(
          effect.from === "undo-bar" ? undoBarRef.current : rowElement(effect.from.row),
        );
        break;
      case "rescue-lost-focus":
        afterPaint(() => {
          const active = document.activeElement;
          if (active === document.body || active?.matches('[data-slot="drawer-popup"]')) {
            bodyRef.current?.focus({ preventScroll: true });
          }
        });
        break;
      case "flash":
        hinted.show(effect.key);
        break;
      case "reveal":
        fresh.show(effect.key);
        afterPaint(() => rowElement(effect.key)?.scrollIntoView({ block: "nearest" }));
        break;
      case "typing-hint":
        typingHint.show(effect.message);
        break;
      case "blur-search":
        if (window.matchMedia("(pointer: coarse)").matches) searchRef.current?.blur();
        break;
      default:
        effect satisfies never;
    }
  }

  const view = useBuyAgainSheet(sheet, onEffect);
  const { trimmedQuery, listName } = view;

  function lockHeightIfNeeded() {
    const element = sheetRef.current;
    if (!element || (lockedSheet !== null && trimmedQuery)) return;
    const popup = element.closest('[data-slot="drawer-popup"]');
    const top = popup ? element.getBoundingClientRect().top - popup.getBoundingClientRect().top : 0;
    setLockedSheet({ height: element.offsetHeight, top: Math.max(0, Math.round(top)) });
  }

  const showFooter = !view.editing && !keyboardUp && !touchTyping;
  const editButton = view.hasHistory && (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={() => sheet.setEditing(!view.editing)}
      className={cn(
        "h-11 rounded-full px-3.5 text-sm font-[700]",
        view.editing ? "bg-area-tint text-area-fg" : "text-muted-foreground",
      )}
    >
      {view.editing ? "Done" : "Edit"}
    </Button>
  );
  const addTypedCard = view.addTyped ? (
    <BuyAgainQuickAddCard
      name={view.addTyped.name}
      quantity={view.addTyped.quantity}
      existing={view.addTyped.existing}
      aisle={view.addTyped.aisle}
      listName={listName}
      enterTarget={view.addTyped.enterTarget}
      onAdd={sheet.addTyped}
    />
  ) : null;

  return (
    <div
      ref={sheetRef}
      style={
        lockedSheet !== null && trimmedQuery
          ? {
              minHeight: `min(${lockedSheet.height}px, calc(var(--drawer-content-max-height) - ${lockedSheet.top}px))`,
            }
          : undefined
      }
      className="flex min-h-0 flex-1 flex-col"
    >
      {panel ? (
        <div className="flex min-h-11 items-center justify-between pr-4 pl-5">
          <h2 id="buy-again-panel" className="text-sm font-[750]">
            Buy again
          </h2>
          {editButton}
        </div>
      ) : (
        <>
          <SheetEyebrow icon={ClockCounterClockwiseIcon} actions={editButton}>
            Buy again · {listName}
          </SheetEyebrow>
          <DrawerTitle className="sr-only">Buy again for {listName}</DrawerTitle>
          <DrawerDescription className="sr-only">
            Tap past buys to put them on {listName}, adjust amounts, or tap Edit to hide items you
            no longer buy.
          </DrawerDescription>
        </>
      )}

      <BuyAgainSearchBar
        searchRef={searchRef}
        query={view.query}
        trimmedQuery={trimmedQuery}
        typingHint={typingHint.value}
        listName={listName}
        hasOtherLists={view.catalog.hasOtherLists}
        includeOtherLists={view.includeOtherLists}
        onQueryChange={(value) => {
          lockHeightIfNeeded();
          if (value.trim() !== trimmedQuery && bodyRef.current) bodyRef.current.scrollTop = 0;
          sheet.type(value);
          typingHint.clear();
        }}
        onClearQuery={() => sheet.type("")}
        onSubmit={(event) => {
          event.preventDefault();
          sheet.enter(view.resultsFor);
        }}
        onFocus={() => {
          lockHeightIfNeeded();
          setTouchTyping(window.matchMedia("(pointer: coarse)").matches);
        }}
        onBlur={() => setTouchTyping(false)}
        onSelectScope={(next) => {
          if (bodyRef.current) bodyRef.current.scrollTop = 0;
          sheet.showOtherLists(next);
        }}
      />

      <div
        ref={bodyRef}
        tabIndex={-1}
        aria-busy={view.loadingList || undefined}
        className={cn(
          "min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 outline-none",
          panel && "mask-b-from-[calc(100%-2rem)] pb-8",
        )}
      >
        <BuyAgainCatalog
          loadingList={view.loadingList}
          catalog={view.catalog}
          allOnList={view.allOnList}
          listName={listName}
          trimmedQuery={trimmedQuery}
          includeOtherLists={view.includeOtherLists}
          runningLowCollapsed={view.runningLowCollapsed}
          runningLowToAddCount={view.toAdd.length}
          bulkUndo={view.bulkUndo}
          bulkUndoActive={view.bulkUndoActive}
          addTypedCard={addTypedCard}
          addTypedAtTop={view.enter?.kind === "add"}
          now={sheet.now}
          viewerId={viewerId}
          openByKey={view.openByKey}
          statusOf={view.status}
          hintedKey={hinted.value}
          freshKey={fresh.value}
          enterKey={view.enterKey}
          editing={view.editing}
          pendingHideKeys={view.hidden}
          collapsingHideKeys={view.folding}
          typedQuantity={view.typedQuantity}
          onShowAllLists={() => sheet.showOtherLists(true)}
          onExpandRunningLow={sheet.expandRunningLow}
          onAddAllRunningLow={() => sheet.addAll(view.resultsFor)}
          onToggleRow={sheet.tap}
          onStepQuantity={sheet.step}
          onHideRow={sheet.hide}
          onUndoHideRow={sheet.undoHide}
        />
      </div>

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <BuyAgainFooter
        undoBar={view.undoBar}
        lastUndoBar={view.lastUndoBar}
        undoBarRef={undoBarRef}
        showFooter={showFooter}
        openCount={view.openCount}
        listName={listName}
        ready={ready}
        panel={panel}
      />
    </div>
  );
}
