import { describe, expect, it } from "vitest";

import {
  createScrollBack,
  createSettling,
  HOLD_AT_LEAST_MS,
  SETTLE_AFTER_MS,
  splitAtViewTop,
  type Fold,
  type SettleClock,
} from "./settling.ts";

/** Timers the test moves on by hand */
class FakeClock implements SettleClock {
  private time = 0;
  private timers: { at: number; run: () => void }[] = [];

  now = () => this.time;

  after = (run: () => void, ms: number) => {
    const timer = { at: this.time + ms, run };
    this.timers.push(timer);
    return () => {
      this.timers = this.timers.filter((each) => each !== timer);
    };
  };

  get pending(): number {
    return this.timers.length;
  }

  advance(ms: number): void {
    const until = this.time + ms;
    for (;;) {
      const next = this.timers.filter((t) => t.at <= until).toSorted((a, b) => a.at - b.at)[0];
      if (!next) break;
      this.timers = this.timers.filter((each) => each !== next);
      this.time = next.at;
      next.run();
    }
    this.time = until;
  }
}

/** Folds the test finishes, fails or leaves running */
class FakeFold {
  started = 0;
  cancelled = 0;
  private current: { resolve: () => void; reject: (error: Error) => void } | null = null;

  fold: Fold = () => {
    this.started++;
    let finish!: { resolve: () => void; reject: (error: Error) => void };
    const done = new Promise<void>((resolve, reject) => {
      finish = { resolve, reject };
    });
    this.current = finish;
    return {
      done,
      cancel: () => {
        this.cancelled++;
        finish.reject(new Error("AbortError"));
      },
    };
  };

  async finish(): Promise<void> {
    this.current?.resolve();
    await Promise.resolve();
    await Promise.resolve();
  }

  async fail(): Promise<void> {
    this.current?.reject(new Error("failed"));
    await Promise.resolve();
    await Promise.resolve();
  }
}

type Row = { id: string; done: boolean };

function setUp() {
  const clock = new FakeClock();
  const fold = new FakeFold();
  const settling = createSettling<Row>(clock, fold.fold);
  const held = () => [...settling.getSnapshot().ids].toSorted();
  return { clock, fold, settling, held };
}

describe("settling just-ticked rows", () => {
  it("holds a touched row until the wait ends and the fold finishes", async () => {
    const { clock, fold, settling, held } = setUp();
    settling.touch("a");
    expect(held()).toEqual(["a"]);
    expect(settling.getSnapshot().quiet).toBe(false);

    clock.advance(SETTLE_AFTER_MS - 1);
    expect(fold.started).toBe(0);
    clock.advance(1);
    expect(fold.started).toBe(1);
    expect(held()).toEqual(["a"]);

    await fold.finish();
    expect(held()).toEqual([]);
    expect(settling.getSnapshot().quiet).toBe(true);
  });

  it("restarts the wait on each touch, so two taps 2 s apart fold together 2.5 s after the second", async () => {
    const { clock, fold, settling, held } = setUp();
    settling.touch("a");
    clock.advance(2_000);
    settling.touch("b");
    clock.advance(2_499);
    expect(fold.started).toBe(0);
    clock.advance(1);
    expect(fold.started).toBe(1);

    await fold.finish();
    expect(held()).toEqual([]);
  });

  it("cancels a running fold on a touch, keeps every row held, and waits again", async () => {
    const { clock, fold, settling, held } = setUp();
    settling.touch("a");
    clock.advance(SETTLE_AFTER_MS);
    settling.touch("b");
    expect(fold.cancelled).toBe(1);
    await fold.finish();
    expect(held()).toEqual(["a", "b"]);

    // The cap of the cancelled fold doesn't clear them either
    clock.advance(SETTLE_AFTER_MS - 1);
    expect(held()).toEqual(["a", "b"]);
    expect(fold.started).toBe(1);
    clock.advance(1);
    expect(fold.started).toBe(2);
    await fold.finish();
    expect(held()).toEqual([]);
  });

  it("keeps the rows held when the fold fails", async () => {
    const { clock, fold, settling, held } = setUp();
    settling.touch("a");
    clock.advance(SETTLE_AFTER_MS);
    await fold.fail();
    clock.advance(1_000);
    expect(held()).toEqual(["a"]);
  });

  it("clears after 500 ms when the fold never finishes, as in a hidden page", () => {
    const { clock, settling, held } = setUp();
    settling.touch("a");
    clock.advance(SETTLE_AFTER_MS + 499);
    expect(held()).toEqual(["a"]);
    clock.advance(1);
    expect(held()).toEqual([]);
    expect(settling.getSnapshot().quiet).toBe(true);
  });

  it("is quiet only once every row is cleared", async () => {
    const { clock, fold, settling } = setUp();
    expect(settling.getSnapshot().quiet).toBe(true);
    settling.touch("a");
    settling.touch("b");
    expect(settling.getSnapshot().quiet).toBe(false);
    clock.advance(SETTLE_AFTER_MS);
    expect(settling.getSnapshot().quiet).toBe(false);
    await fold.finish();
    expect(settling.getSnapshot().quiet).toBe(true);
  });

  it("shows a held look in place of its item, until let go while the row stays held", () => {
    const { settling, held } = setUp();
    const items = [
      { id: "a", done: false },
      { id: "b", done: false },
    ];
    settling.touch("a", { id: "a", done: true });
    expect(settling.shown(items)).toEqual([
      { id: "a", done: true },
      { id: "b", done: false },
    ]);
    expect(settling.getSnapshot().looks.has("a")).toBe(true);

    settling.letGo("a");
    expect(settling.shown(items)).toEqual(items);
    expect(settling.getSnapshot().looks.has("a")).toBe(false);
    expect(held()).toEqual(["a"]);
  });

  it("restarts the wait when a look is let go", () => {
    const { clock, fold, settling } = setUp();
    settling.touch("a", { id: "a", done: true });
    clock.advance(2_000);
    settling.letGo("a");
    clock.advance(2_499);
    expect(fold.started).toBe(0);
    clock.advance(1);
    expect(fold.started).toBe(1);
  });

  it("keeps an earlier look when a later touch gives none", () => {
    const { settling } = setUp();
    settling.touch("a", { id: "a", done: true });
    settling.touch("a");
    expect(settling.shown([{ id: "a", done: false }])).toEqual([{ id: "a", done: true }]);
  });

  it("drops the looks with the rows once they settle", async () => {
    const { clock, fold, settling } = setUp();
    settling.touch("a", { id: "a", done: true });
    clock.advance(SETTLE_AFTER_MS);
    await fold.finish();
    expect(settling.shown([{ id: "a", done: false }])).toEqual([{ id: "a", done: false }]);
  });

  it("does nothing more once stopped", async () => {
    const { clock, fold, settling, held } = setUp();
    settling.touch("a");
    settling.stop();
    clock.advance(SETTLE_AFTER_MS * 2);
    expect(fold.started).toBe(0);

    settling.touch("b");
    clock.advance(SETTLE_AFTER_MS);
    settling.stop();
    expect(fold.cancelled).toBe(1);
    expect(clock.pending).toBe(0);
    await fold.finish();
    expect(held()).toEqual(["a", "b"]);
  });

  it("tells each subscriber about each change once", async () => {
    const { clock, fold, settling } = setUp();
    let heard = 0;
    const unsubscribe = settling.subscribe(() => heard++);
    settling.touch("a", { id: "a", done: true });
    expect(heard).toBe(1);
    settling.letGo("a");
    expect(heard).toBe(2);
    clock.advance(SETTLE_AFTER_MS);
    expect(heard).toBe(2);
    await fold.finish();
    expect(heard).toBe(3);

    unsubscribe();
    settling.touch("b");
    expect(heard).toBe(3);
  });
});

describe("rows someone else changed", () => {
  it("are held for a wait of their own when nothing is settling", () => {
    const { clock, fold, settling, held } = setUp();
    settling.holdForOthers(["a", "b"]);
    expect(held()).toEqual(["a", "b"]);
    clock.advance(SETTLE_AFTER_MS - 1);
    expect(fold.started).toBe(0);
    clock.advance(1);
    expect(fold.started).toBe(1);
  });

  it("join your own ticks' wait instead of making it longer", () => {
    const { clock, fold, settling, held } = setUp();
    settling.touch("mine");
    clock.advance(1_000);
    settling.holdForOthers(["theirs"]);
    expect(held()).toEqual(["mine", "theirs"]);
    clock.advance(SETTLE_AFTER_MS - 1_000);
    expect(fold.started).toBe(1);
  });

  it("stay long enough to be seen when that wait is about to end", () => {
    const { clock, fold, settling } = setUp();
    settling.touch("mine");
    clock.advance(SETTLE_AFTER_MS - 100);
    settling.holdForOthers(["theirs"]);
    clock.advance(HOLD_AT_LEAST_MS - 1);
    expect(fold.started).toBe(0);
    clock.advance(1);
    expect(fold.started).toBe(1);
  });
});

describe("a press or a scroll", () => {
  it("restarts a running wait, so nothing folds under a reaching finger", () => {
    const { clock, fold, settling } = setUp();
    settling.touch("a");
    clock.advance(SETTLE_AFTER_MS - 1);
    settling.stir();
    clock.advance(SETTLE_AFTER_MS - 1);
    expect(fold.started).toBe(0);
    clock.advance(1);
    expect(fold.started).toBe(1);
  });

  it("starts no wait when nothing is settling", () => {
    const { clock, settling } = setUp();
    settling.stir();
    expect(clock.pending).toBe(0);
  });
});

const part = (name: string, top: number, height = 44) => ({ part: name, top, height });

describe("rows leaving above the view", () => {
  it("fold where they are when they're in view", () => {
    expect(splitAtViewTop([part("milk", 300)], 120)).toEqual({ fold: ["milk"], scrollBack: 0 });
  });

  it("go at once with the page scrolling back by their height, partly hidden ones too", () => {
    expect(
      splitAtViewTop([part("milk", -200), part("eggs", 100, 76), part("tea", 400)], 120),
    ).toEqual({ fold: ["tea"], scrollBack: 120 });
  });

  it("send the page back by their height from where it was last scrolled to, once", () => {
    const back = createScrollBack();
    back.leaving(120, 500);
    back.scrolled(540);
    expect(back.gone()).toBe(420);
    expect(back.gone()).toBeNull();
  });

  it("don't move the page when nothing left from above, or a tap put them back", () => {
    const back = createScrollBack();
    back.leaving(0, 500);
    expect(back.gone()).toBeNull();
    back.leaving(44, 500);
    back.calledOff();
    expect(back.gone()).toBeNull();
  });
});
