import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A stand-in for Sonner that keeps what's on screen. Like Sonner, dismissing a toast (or all of
// them) calls its onDismiss.
type Options = {
  id: string;
  description?: string;
  duration?: number;
  action?: { label: string; onClick: () => void };
  onDismiss?: () => void;
};
type Shown = { id: string; message: string; type?: string; options: Options; open: boolean };

const sonner = vi.hoisted(() => {
  const shown: Shown[] = [];
  const create =
    (type?: string) =>
    (message: string, options: Options): string => {
      shown.push({ id: options.id, message, type, options, open: true });
      return options.id;
    };
  const close = (one: Shown) => {
    one.open = false;
    one.options.onDismiss?.();
  };
  const toast = Object.assign(create(), {
    info: create("info"),
    error: create("error"),
    dismiss: (id?: string) => {
      for (const one of shown.filter((each) => each.open && (id === undefined || each.id === id))) {
        close(one);
      }
    },
  });
  return { shown, toast, close };
});

vi.mock("sonner", () => ({ toast: sonner.toast }));

const onScreen = () => sonner.shown.filter((each) => each.open).map((each) => each.message);
const last = () => {
  const item = sonner.shown.at(-1);
  if (!item) throw new Error("No toast shown");
  return item;
};

/** The person taps its button */
function tap(toast: Shown) {
  toast.open = false;
  toast.options.action?.onClick();
}

// Each test starts with nothing on screen
let feedback: typeof import("./feedback.ts");
beforeEach(async () => {
  vi.useFakeTimers();
  sonner.shown.length = 0;
  vi.resetModules();
  feedback = await import("./feedback.ts");
  // Sonner loads on first use in the app; here it's there before the first toast, as once the
  // Toaster has loaded
  await feedback.loadToasts();
});
afterEach(() => vi.useRealTimers());

describe("how long a toast stays", () => {
  it.each([
    ["a notice", () => feedback.notify("Groceries deleted"), 4_000],
    ["a notice with a second line", () => feedback.notify("Welcome", "Say hello"), 6_000],
    ["an Undo", () => feedback.offerUndo("Milk removed", () => {}), 6_000],
    [
      "an Undo with a second line",
      () => feedback.offerUndo("3 cleared", () => {}, { detail: "Milk, eggs and bread" }),
      8_000,
    ],
    ["a failure", () => feedback.changeFailed(new Error("offline"), "Couldn't save."), 8_000],
  ])("keeps %s on screen for its time", (_kind, show, ms) => {
    show();
    vi.advanceTimersByTime(ms - 1);
    expect(onScreen()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(onScreen()).toHaveLength(0);
  });
});

describe("before Sonner has loaded", () => {
  it("shows what was asked for, in order, once it arrives", async () => {
    vi.resetModules();
    feedback = await import("./feedback.ts");
    const onCommit = vi.fn();
    feedback.offerUndo("Bins out deleted", () => {}, { onCommit });
    feedback.notify("Groceries deleted");
    expect(onScreen()).toEqual([]);

    await feedback.loadToasts();
    expect(onScreen()).toEqual(["Groceries deleted"]);
    expect(onCommit).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(4_000);
    expect(onScreen()).toEqual([]);
  });
});

describe("one toast at a time", () => {
  it("replaces the toast on screen, saving the change an Undo in it held back", () => {
    const onUndo = vi.fn();
    const onCommit = vi.fn();
    feedback.offerUndo("Bins out deleted", onUndo, { onCommit });
    feedback.notify("Groceries deleted");

    expect(onScreen()).toEqual(["Groceries deleted"]);
    expect(onCommit).toHaveBeenCalledOnce();
    expect(onUndo).not.toHaveBeenCalled();
  });

  it("saves the change when the Undo toast times out or is swiped away, and not after Undo", () => {
    const timedOut = vi.fn();
    feedback.offerUndo("Bins out deleted", () => {}, { onCommit: timedOut });
    vi.advanceTimersByTime(6_000);
    expect(timedOut).toHaveBeenCalledOnce();

    const swiped = vi.fn();
    feedback.offerUndo("Mop deleted", () => {}, { onCommit: swiped });
    sonner.close(last());
    expect(swiped).toHaveBeenCalledOnce();

    const undone = vi.fn();
    const notCommitted = vi.fn();
    feedback.offerUndo("Vacuum deleted", undone, { onCommit: notCommitted });
    tap(last());
    vi.advanceTimersByTime(10_000);
    expect(undone).toHaveBeenCalledOnce();
    expect(notCommitted).not.toHaveBeenCalled();
  });
});

describe("pausing while someone reads it", () => {
  // Just enough of a browser for the listeners: a toast element and the events that reach it
  class FakeElement {
    readonly inToast: boolean;
    constructor(inToast: boolean) {
      this.inToast = inToast;
    }
    closest() {
      return this.inToast ? this : null;
    }
  }
  const listeners = new Map<string, ((event: object) => void)[]>();
  const fire = (type: string, event: object) => {
    for (const listener of listeners.get(type) ?? []) listener(event);
  };
  const toastElement = new FakeElement(true);
  const page = new FakeElement(false);

  beforeEach(async () => {
    listeners.clear();
    vi.stubGlobal("Element", FakeElement);
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("document", {
      hidden: false,
      addEventListener: (type: string, listener: (event: object) => void) => {
        listeners.set(type, [...(listeners.get(type) ?? []), listener]);
      },
    });
    vi.resetModules();
    feedback = await import("./feedback.ts");
    await feedback.loadToasts();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("holds the time while keyboard focus is in the toast", () => {
    feedback.notify("Groceries deleted");
    vi.advanceTimersByTime(3_000);
    fire("focusin", { target: toastElement });
    vi.advanceTimersByTime(10_000);
    expect(onScreen()).toHaveLength(1);

    fire("focusout", { relatedTarget: page });
    vi.advanceTimersByTime(999);
    expect(onScreen()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(onScreen()).toHaveLength(0);
  });

  it("doesn't count a phone's tap as hovering, so the toast still goes", () => {
    feedback.notify("Groceries deleted");
    fire("pointerdown", { target: toastElement });
    fire("pointerup", {});
    fire("mouseover", { target: toastElement });
    vi.advanceTimersByTime(4_000);
    expect(onScreen()).toHaveLength(0);
  });
});
