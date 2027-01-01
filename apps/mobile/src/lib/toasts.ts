import type { Toast } from "@taskhold/core/lib/platform.ts";

const SHOWN_FOR_MS: Record<Toast["kind"], { oneLine: number; twoLines: number }> = {
  notice: { oneLine: 4_000, twoLines: 6_000 },
  action: { oneLine: 6_000, twoLines: 8_000 },
  failure: { oneLine: 8_000, twoLines: 8_000 },
};

export type Toasts = {
  show: (toast: Toast) => void;
  act: () => void;
  close: () => void;
  current: () => Toast | null;
  subscribe: (listener: () => void) => () => void;
};

export function createToasts(): Toasts {
  let current: Toast | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();

  function set(next: Toast | null) {
    clearTimeout(timer);
    current = next;
    for (const listener of listeners) listener();
  }

  function close() {
    const closed = current;
    if (!closed) return;
    set(null);
    closed.onClose?.();
  }

  return {
    show(toast) {
      close();
      set(toast);
      const { oneLine, twoLines } = SHOWN_FOR_MS[toast.kind];
      timer = setTimeout(close, toast.detail ? twoLines : oneLine);
    },
    act() {
      const action = current?.action;
      if (!action) return;
      set(null);
      action.onClick();
    },
    close,
    current: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const toasts = createToasts();
