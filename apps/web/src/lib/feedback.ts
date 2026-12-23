// Toasts: the brief slips above the dock. Every one in the app goes through here (lint enforces
// it), so they follow the rules in apps/web/DESIGN.md ("Toasts"): when one shows at all, how long
// it stays, and only one at a time.
import { useSyncExternalStore } from "react";

import { errorMessage } from "./api.ts";

// Sonner isn't in the chunks the first paint waits for: it loads with the Toaster (routes/__root.tsx)
// or at the first toast, whichever comes first. Until then what it's asked to do waits, in order.
type Sonner = typeof import("sonner");
let sonner: Sonner | undefined;
let loading: Promise<void> | undefined;

/** Loads Sonner, so toasts show at once */
export function loadToasts(): Promise<void> {
  loading ??= import("sonner").then(
    (loaded) => {
      sonner = loaded;
    },
    (error: unknown) => {
      loading = undefined;
      throw error;
    },
  );
  return loading;
}

function withSonner(run: (loaded: Sonner) => void): void {
  if (sonner) run(sonner);
  else
    void loadToasts().then(
      () => sonner && run(sonner),
      () => {},
    );
}

type ToastKind = "notice" | "action" | "failure";

// How long each kind stays, with one line and with a second line
const SHOWN_FOR_MS: Record<ToastKind, readonly [oneLine: number, twoLines: number]> = {
  notice: [4_000, 6_000],
  action: [6_000, 8_000],
  failure: [8_000, 8_000],
};

type ToastId = string;

/** The toast on screen, if any */
let current: ToastId | undefined;
/** Each toast's id is made here, so it's known before Sonner has loaded */
let lastId = 0;

/** Told whenever a toast comes or goes */
const watchers = new Set<() => void>();
const tellWatchers = () => {
  for (const watcher of watchers) watcher();
};

/** Whether a toast is on screen: the dock folds its add field to make room for it */
export function useToastShown(): boolean {
  return useSyncExternalStore(
    watchToasts,
    () => current !== undefined,
    () => false,
  );
}

function watchToasts(watcher: () => void) {
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
}

/**
 * Shows a toast in place of the one on screen. The one it replaces closes as if it timed out, so
 * an Undo in it is saved.
 */
function show(
  kind: ToastKind,
  message: string,
  detail: string | undefined,
  options: {
    type?: "info" | "error";
    action?: ToastAction;
    /** Runs when it closes without its action: timed out, swiped away or replaced */
    onClose?: () => void;
  } = {},
): void {
  // Cleared first, so the toast being replaced doesn't count as gone
  current = undefined;
  stopClock();
  const { type, action, onClose } = options;
  lastId += 1;
  const id: ToastId = `toast-${lastId}`;
  const closedWithoutAction = () => {
    onClose?.();
    closed(id);
  };
  withSonner(({ toast }) => {
    toast.dismiss();
    const create = type ? toast[type] : toast;
    create(message, {
      id,
      description: detail,
      // The clock below times it, so Sonner's own timer never runs
      duration: Number.POSITIVE_INFINITY,
      ...(action && {
        action: {
          label: action.label,
          onClick: () => {
            action.onClick();
            closed(id);
          },
        },
      }),
      onDismiss: closedWithoutAction,
    });
  });
  current = id;
  tellWatchers();
  startClock(id, SHOWN_FOR_MS[kind][detail ? 1 : 0]);
}

/** A toast went (timed out, swiped away, tapped) */
function closed(id: ToastId) {
  if (id !== current) return;
  current = undefined;
  tellWatchers();
  stopClock();
}

/*
 * The clock that closes a toast. Sonner has one too, but it doesn't stop for keyboard focus, and
 * on a phone a tap on the toast's text counts as a hover that pauses it until the next tap
 * elsewhere. This one pauses while someone reads or reaches for the toast: a finger on it, a mouse
 * over it, keyboard focus in it, or the app in the background.
 */
type Hold = "pointer" | "hover" | "focus" | "hidden";
const holds = new Set<Hold>();
let clock: {
  id: ToastId;
  left: number;
  since: number;
  timer?: ReturnType<typeof setTimeout>;
} | null = null;

function startClock(id: ToastId, ms: number) {
  watchForReaders();
  clock = { id, left: ms, since: performance.now() };
  runClock();
}

function stopClock() {
  if (clock?.timer !== undefined) clearTimeout(clock.timer);
  clock = null;
}

/** Counts down while nothing holds the toast, and stops (keeping the time left) while something does */
function runClock() {
  if (!clock) return;
  if (clock.timer !== undefined) {
    clearTimeout(clock.timer);
    clock.timer = undefined;
    clock.left -= performance.now() - clock.since;
  }
  if (holds.size > 0) return;
  const { id } = clock;
  clock.since = performance.now();
  clock.timer = setTimeout(
    () => {
      clock = null;
      // Calls its onDismiss, which closes it like a swipe would
      withSonner(({ toast }) => toast.dismiss(id));
    },
    Math.max(0, clock.left),
  );
}

function setHold(hold: Hold, on: boolean) {
  if (holds.has(hold) === on) return;
  if (on) holds.add(hold);
  else holds.delete(hold);
  runClock();
}

let watching = false;

function inToast(node: EventTarget | null) {
  return node instanceof Element && node.closest("[data-sonner-toast]") !== null;
}

function watchForReaders() {
  if (watching || typeof document === "undefined") return;
  watching = true;
  // A phone's tap also fires mouse events; only a real mouse hovers
  const mouse = window.matchMedia("(hover: hover) and (pointer: fine)");

  document.addEventListener(
    "pointerdown",
    (event) => {
      if (inToast(event.target)) setHold("pointer", true);
    },
    true,
  );
  for (const type of ["pointerup", "pointercancel"] as const) {
    document.addEventListener(type, () => setHold("pointer", false), true);
  }
  document.addEventListener("mouseover", (event) => {
    if (mouse.matches) setHold("hover", inToast(event.target));
  });
  document.addEventListener("mouseout", (event) => {
    if (event.relatedTarget === null) setHold("hover", false);
  });
  document.addEventListener("focusin", (event) => setHold("focus", inToast(event.target)));
  document.addEventListener("focusout", (event) => setHold("focus", inToast(event.relatedTarget)));
  setHold("hidden", document.hidden);
  document.addEventListener("visibilitychange", () => setHold("hidden", document.hidden));
}

/** A toast's one button: "Undo", "View" */
type ToastAction = { label: string; onClick: () => void };

/**
 * A brief notice after a change that can be taken back, e.g. "Milk removed". Pass `onCommit` for
 * a change that should only reach the server once the toast closes without Undo.
 */
export function offerUndo(
  message: string,
  onUndo: () => void,
  { detail, onCommit }: { detail?: string; onCommit?: () => void } = {},
): void {
  let settled = false;
  const commit = () => {
    if (settled) return;
    settled = true;
    onCommit?.();
  };
  show("action", message, detail, {
    action: {
      label: "Undo",
      onClick: () => {
        if (settled) return;
        settled = true;
        onUndo();
      },
    },
    onClose: commit,
  });
}

/**
 * A brief notice for a result that isn't on screen, e.g. after a dialog took the person somewhere
 * else ("Groceries deleted"). Not for changes the screen already shows.
 */
export function notify(message: string, detail?: string): void {
  show("notice", message, detail);
}

/** A notice about a housemate, with the info icon: "Sam is already out shopping" */
export function inform(message: string, detail?: string): void {
  show("notice", message, detail, { type: "info" });
}

/** A brief notice with a single follow-up action, e.g. "Taskhold has been updated" · "See what's new" */
export function notifyAction(message: string, action: ToastAction, detail?: string): void {
  show("action", message, detail, { action });
}

/**
 * Says that a change made in the background (a tap, a swipe) didn't save. Errors in forms and
 * dialogs stay next to the form.
 */
export function changeFailed(err: unknown, fallback: string): void {
  show("failure", errorMessage(err, fallback), undefined, { type: "error" });
}
