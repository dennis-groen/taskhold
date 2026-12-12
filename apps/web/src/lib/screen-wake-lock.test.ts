import { describe, expect, it } from "vitest";

import { keepScreenOn, type ScreenLock, type WakeLockDevice } from "./screen-wake-lock.ts";

/** A lock the fake hands out: the test can let it go "by the browser" */
class FakeLock implements ScreenLock {
  released = false;
  private listeners: (() => void)[] = [];

  release(): Promise<void> {
    this.letGo();
    return Promise.resolve();
  }

  onRelease(listener: () => void): void {
    this.listeners.push(listener);
  }

  /** The browser lets the lock go, as it does when the page is hidden */
  letGo(): void {
    if (this.released) return;
    this.letGoQuietly();
    this.announceRelease();
  }

  /** The lock is gone, but its release event hasn't fired yet */
  letGoQuietly(): void {
    this.released = true;
  }

  announceRelease(): void {
    const listeners = this.listeners;
    this.listeners = [];
    for (const listener of listeners) listener();
  }
}

/** A device whose requests wait for the test to grant or refuse them */
class FakeDevice implements WakeLockDevice {
  isSupported = true;
  isVisible = true;
  pending: { grant: () => FakeLock; refuse: () => void }[] = [];
  requests = 0;
  private listeners = new Set<() => void>();

  supported = () => this.isSupported;
  visible = () => this.isVisible;

  onVisibilityChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  get listening(): number {
    return this.listeners.size;
  }

  request(): Promise<ScreenLock> {
    this.requests++;
    return new Promise((resolve, reject) => {
      this.pending.push({
        grant: () => {
          const lock = new FakeLock();
          resolve(lock);
          return lock;
        },
        refuse: () => reject(new Error("NotAllowedError")),
      });
    });
  }

  /** Grants the oldest request still on its way and waits for keepScreenOn to see it */
  async grant(): Promise<FakeLock> {
    const lock = this.next().grant();
    await settle();
    return lock;
  }

  async refuse(): Promise<void> {
    this.next().refuse();
    await settle();
  }

  private next() {
    const request = this.pending.shift();
    if (!request) throw new Error("No request is on its way");
    return request;
  }

  /** Hides the page; the browser lets the lock go, as it does */
  hide(lock?: FakeLock): void {
    this.isVisible = false;
    lock?.letGo();
    for (const listener of this.listeners) listener();
  }

  show(): void {
    this.isVisible = true;
    for (const listener of this.listeners) listener();
  }
}

function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function start(device: FakeDevice) {
  const reports: boolean[] = [];
  const stop = keepScreenOn(device, (held) => reports.push(held));
  return { reports, stop, held: () => reports.at(-1) ?? false };
}

describe("keeping the screen on", () => {
  it("holds a lock while the page is visible and reports it held", async () => {
    const device = new FakeDevice();
    const { held } = start(device);
    expect(device.requests).toBe(1);
    await device.grant();
    expect(held()).toBe(true);
  });

  it("never asks where the device has no wake lock, and reports nothing held", () => {
    const device = new FakeDevice();
    device.isSupported = false;
    const { reports } = start(device);
    device.show();
    expect(device.requests).toBe(0);
    expect(reports).not.toContain(true);
  });

  it("doesn't ask while the page is hidden, then asks when it comes back", async () => {
    const device = new FakeDevice();
    device.isVisible = false;
    const { held } = start(device);
    expect(device.requests).toBe(0);
    device.show();
    expect(device.requests).toBe(1);
    await device.grant();
    expect(held()).toBe(true);
  });

  it("reports the lock gone when the page is hidden, and asks again when it comes back", async () => {
    const device = new FakeDevice();
    const { held } = start(device);
    const lock = await device.grant();
    device.hide(lock);
    expect(held()).toBe(false);
    expect(device.requests).toBe(1);
    device.show();
    expect(device.requests).toBe(2);
    await device.grant();
    expect(held()).toBe(true);
  });

  it("doesn't ask again on return while the first request is still on its way", async () => {
    const device = new FakeDevice();
    start(device);
    device.hide();
    device.show();
    expect(device.requests).toBe(1);
  });

  it("doesn't ask again on a visibility change while the current lock still holds", async () => {
    const device = new FakeDevice();
    start(device);
    await device.grant();
    device.show();
    expect(device.requests).toBe(1);
  });

  it("lets go of a lock that arrives after stop, and never reports it held", async () => {
    const device = new FakeDevice();
    const { reports, stop } = start(device);
    stop();
    const lock = await device.grant();
    expect(lock.released).toBe(true);
    expect(reports).not.toContain(true);
  });

  it("ignores a late release of an earlier lock once a newer one holds", async () => {
    const device = new FakeDevice();
    const { held } = start(device);
    const first = await device.grant();
    // Hidden without the browser letting go yet, then shown: the first lock is let go late,
    // after a newer one is asked for and held
    first.letGoQuietly();
    device.hide();
    device.show();
    await device.grant();
    expect(held()).toBe(true);
    first.announceRelease();
    expect(held()).toBe(true);
  });

  it("reports a refused request as not held, and asks again on the next return", async () => {
    const device = new FakeDevice();
    const { held } = start(device);
    await device.refuse();
    expect(held()).toBe(false);
    device.hide();
    device.show();
    expect(device.requests).toBe(2);
    await device.grant();
    expect(held()).toBe(true);
  });

  it("on stop, stops listening, releases the current lock and reports it gone", async () => {
    const device = new FakeDevice();
    const { held, stop } = start(device);
    const lock = await device.grant();
    expect(device.listening).toBe(1);
    stop();
    expect(device.listening).toBe(0);
    expect(lock.released).toBe(true);
    expect(held()).toBe(false);
    device.show();
    expect(device.requests).toBe(1);
  });
});
