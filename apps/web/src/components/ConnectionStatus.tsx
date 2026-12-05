import { onlineManager } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";

import {
  ArrowClockwiseIcon,
  ArrowsClockwiseIcon,
  CaretRightIcon,
  CheckIcon,
  ClockIcon,
  CloudSlashIcon,
} from "@/components/icons.ts";
import { SHEET_BODY, SheetContent, SheetEyebrow } from "@/components/layout/Sheet.tsx";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { changesLabel, type RowPhase } from "@/lib/connection-row.ts";
import type { WaitingChange } from "@/lib/offline-changes.ts";
import type { ConnectionStatus as Status } from "@/lib/use-connection-status.ts";
import { cn } from "cn";

// When the connection went, for "Offline since 9:31". Kept outside React so it survives pages.
let offlineSince: number | null = null;
const offlineListeners = new Set<() => void>();

function recordOfflineSince(online: boolean) {
  const next = online ? null : (offlineSince ?? Temporal.Now.instant().epochMilliseconds);
  if (next === offlineSince) return;
  offlineSince = next;
  for (const listener of offlineListeners) listener();
}

onlineManager.subscribe(recordOfflineSince);

/** The row's fill and icon colour for each phase */
function tone(status: Status): string {
  switch (status.phase) {
    case "sending":
    case "synced":
      return "bg-area-tint [--row-icon:var(--area-fg)]";
    case "stuck":
      return "bg-[color-mix(in_oklab,var(--warn-tint)_50%,transparent)] [--row-icon:var(--muted-foreground)]";
    case "hidden":
    case "pending":
    case "offline":
      // Tinted at first, then a quieter half tint for the rest of a long spell offline. Never the
      // add field's grey, so it can't read as a second field.
      return status.fresh
        ? "bg-(--warn-tint) [--row-icon:var(--warn)]"
        : "bg-[color-mix(in_oklab,var(--warn-tint)_50%,transparent)] [--row-icon:var(--warn)]";
  }
}

function RowIcon({ phase }: { phase: RowPhase }) {
  const className = "size-5 text-(--row-icon)";
  switch (phase) {
    case "sending":
      return (
        <ArrowsClockwiseIcon
          aria-hidden
          weight="bold"
          className={cn(
            className,
            "animate-spin [animation-duration:1.2s] motion-reduce:animate-none",
          )}
        />
      );
    case "synced":
      return <CheckIcon aria-hidden weight="bold" className={className} />;
    case "stuck":
      return <ClockIcon aria-hidden weight="bold" className={className} />;
    case "hidden":
    case "pending":
    case "offline":
      return <CloudSlashIcon aria-hidden weight="bold" className={className} />;
  }
}

/** Offline and stuck lead to the list of what's waiting; sending and synced only report */
const opensList = (phase: RowPhase) => phase === "offline" || phase === "stuck";

/**
 * The phone's row, in the dock above the add field (HouseholdShell folds it in and out). Its icon
 * sits over the add field's +, its words line up with the field's placeholder. Opens the list of
 * what's waiting.
 */
export function ConnectionDockRow({ status, onOpen }: { status: Status; onOpen: () => void }) {
  const { text, phase } = status;
  if (!text) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={text.label}
      className={cn(
        // Reaches up into the dock's padding, so the tap target is 46px though the row looks 40px
        "relative mb-1.5 flex min-h-10 w-full items-center gap-1 rounded-[22px] py-1.5 pr-3.5 text-left text-[0.9375rem] leading-tight outline-none transition-[background-color,scale] duration-[600ms,150ms] ease-(--ease-out) before:absolute before:inset-x-0 before:-top-1.5 before:bottom-0 focus-visible:ring-3 focus-visible:ring-ring/80 active:scale-[0.98] motion-reduce:transition-none",
        tone(status),
      )}
    >
      <span aria-hidden className="grid w-12 shrink-0 place-items-center self-stretch">
        <RowIcon phase={phase} />
      </span>
      <span
        aria-hidden
        className="min-w-0 flex-1 font-[550] text-balance text-muted-foreground tabular-nums"
      >
        <b className="font-[700] text-foreground">{text.title}</b>
        <span className="mx-[0.3em]">·</span>
        {text.detail}
      </span>
      {opensList(phase) && (
        <CaretRightIcon
          aria-hidden
          weight="bold"
          className="size-3.5 shrink-0 text-muted-foreground"
        />
      )}
    </button>
  );
}

/** The sidebar's card on wide screens: the same row, its words on two lines */
export function ConnectionRailCard({ status, onOpen }: { status: Status; onOpen: () => void }) {
  const { text, phase } = status;
  if (!status.shown || !text) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={text.label}
      className={cn(
        "mx-0 mb-3 flex min-h-13 w-full items-center gap-1 rounded-xl py-1.5 pr-3 text-left outline-none transition-[background-color,filter] duration-[600ms,150ms] ease-(--ease-out) hover:brightness-[0.97] focus-visible:ring-3 focus-visible:ring-ring/80 motion-reduce:transition-none starting:opacity-0",
        tone(status),
      )}
    >
      <span aria-hidden className="grid w-10 shrink-0 place-items-center self-stretch">
        <RowIcon phase={phase} />
      </span>
      <span aria-hidden className="flex min-w-0 flex-1 flex-col gap-0.5 leading-tight">
        <b className="text-sm font-[700]">{text.title}</b>
        <span className="text-[0.8125rem] font-[550] text-muted-foreground tabular-nums">
          {text.detail}
        </span>
      </span>
      {opensList(phase) && (
        <CaretRightIcon
          aria-hidden
          weight="bold"
          className="size-3.5 shrink-0 text-muted-foreground"
        />
      )}
    </button>
  );
}

/**
 * The parts of the connection status that aren't placed in the dock or sidebar: what a screen
 * reader is told when the state changes (once per change, never per tick), and the list of what's
 * waiting, opened from the row: saved on this phone, sent on their own when the connection is back
 * (TanStack Query pauses them), with "Try now".
 */
export function ConnectionStatus({
  status,
  open,
  onOpenChange,
}: {
  status: Status;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const since = useOfflineSince(status.online);
  const { waiting } = status;
  const stuck = status.online && waiting.length > 0;
  return (
    <>
      <output className="sr-only">{status.said}</output>
      <Drawer open={open} onOpenChange={onOpenChange}>
        <SheetContent>
          <SheetEyebrow icon={status.online ? ArrowsClockwiseIcon : CloudSlashIcon}>
            {status.online
              ? stuck
                ? "Online"
                : "Back online"
              : `Offline${since ? ` since ${clock(since)}` : ""}`}
          </SheetEyebrow>
          <div className={cn(SHEET_BODY, "pt-1")}>
            <WaitingSummary count={waiting.length} stuck={stuck} />
            {waiting.length > 0 && <WaitingList waiting={waiting} />}
            <TryNow onTry={status.retry} />
          </div>
        </SheetContent>
      </Drawer>
    </>
  );
}

/** When this device went offline (epoch ms), or null while it's online */
function useOfflineSince(online: boolean): number | null {
  const since = useSyncExternalStore(
    (onChange) => {
      offlineListeners.add(onChange);
      return () => offlineListeners.delete(onChange);
    },
    () => offlineSince,
  );
  useEffect(() => {
    recordOfflineSince(online);
  }, [online]);
  return since;
}

/** The sheet's title and the line under it: how many changes wait, and that they sync by themselves */
function WaitingSummary({ count, stuck }: { count: number; stuck: boolean }) {
  const one = count === 1;
  return (
    <>
      <DrawerTitle className="text-[1.75rem] leading-[1.1] font-[850] tracking-[-0.02em] [font-stretch:118%]">
        {count === 0 ? "Nothing waiting" : `${changesLabel(count)} waiting`}
      </DrawerTitle>
      <DrawerDescription className="mt-2 text-[0.9375rem] text-pretty text-muted-foreground">
        {count === 0
          ? "Everything you've done is saved. Changes you make offline wait on this phone and sync on their own."
          : stuck
            ? `Couldn't send ${one ? "it" : "them"} yet. ${one ? "It" : "They"} will retry on ${one ? "its" : "their"} own.`
            : `${one ? "It's" : "They're"} saved on this phone and ${one ? "syncs" : "sync"} on ${one ? "its" : "their"} own when you're back online. You don't need to do anything.`}
      </DrawerDescription>
    </>
  );
}

function WaitingList({ waiting }: { waiting: WaitingChange[] }) {
  return (
    <ul className="mt-4 max-h-[40dvh] divide-y divide-border overflow-y-auto">
      {waiting.map((change) => (
        <li key={change.id} className="flex min-h-14 items-center gap-3 py-2">
          <span
            aria-hidden
            className="grid size-8 shrink-0 place-items-center rounded-full bg-muted"
          >
            <CheckIcon weight="bold" className="size-4" />
          </span>
          <span className="min-w-0 flex-1">
            <b className="block truncate font-[650]">{change.what}</b>
            <span className="block text-[0.8125rem] text-muted-foreground">
              {change.area} · {clock(change.at)}
            </span>
          </span>
          <span className="text-[0.8125rem] font-[650] text-muted-foreground">Waiting</span>
        </li>
      ))}
    </ul>
  );
}

/** Sends what's waiting now instead of on the next retry, if the connection allows */
function TryNow({ onTry }: { onTry: () => void }) {
  return (
    <Button variant="secondary" size="xl" className="mt-4 w-full rounded-2xl" onClick={onTry}>
      <ArrowClockwiseIcon />
      Try now
    </Button>
  );
}

/** "9:31" */
function clock(epochMs: number): string {
  return Temporal.Instant.fromEpochMilliseconds(epochMs)
    .toZonedDateTimeISO(Temporal.Now.timeZoneId())
    .toLocaleString("en-GB", { hour: "2-digit", minute: "2-digit" });
}
