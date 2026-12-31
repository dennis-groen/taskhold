import type { Toast } from "@taskhold/core/lib/platform.ts";
import { useSyncExternalStore } from "react";

type Sonner = typeof import("sonner");
let sonner: Sonner | undefined;
let loading: Promise<void> | undefined;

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

const SHOWN_FOR_MS: Record<Toast["kind"], readonly [oneLine: number, twoLines: number]> = {
  notice: [4_000, 6_000],
  action: [6_000, 8_000],
  failure: [8_000, 8_000],
};

type ToastId = string;

let current: ToastId | undefined;
let lastId = 0;

const watchers = new Set<() => void>();
const tellWatchers = () => {
  for (const watcher of watchers) watcher();
};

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

export function showToast({ kind, message, detail, tone, action, onClose }: Toast): void {
  current = undefined;
  stopClock();
  lastId += 1;
  const id: ToastId = `toast-${lastId}`;
  const closedWithoutAction = () => {
    onClose?.();
    closed(id);
  };
  withSonner(({ toast }) => {
    toast.dismiss();
    const create = tone ? toast[tone] : toast;
    create(message, {
      id,
      description: detail,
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

function closed(id: ToastId) {
  if (id !== current) return;
  current = undefined;
  tellWatchers();
  stopClock();
}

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
