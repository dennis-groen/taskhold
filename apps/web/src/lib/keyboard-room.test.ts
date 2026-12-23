import { describe, expect, it } from "vitest";

import { keyboardTakesRoom, tallestSeen, type WindowSize } from "./keyboard-room.ts";

/** Follows a window through its sizes, and says whether a keyboard has room at the last */
function after(...sizes: [WindowSize, ...WindowSize[]]): boolean {
  const tallest = sizes.reduce(tallestSeen);
  return keyboardTakesRoom(tallest, sizes.at(-1) ?? sizes[0]);
}

const PHONE = { width: 412, height: 839 };

describe("keyboardTakesRoom", () => {
  it("is when the page gets shorter by a keyboard, until it's back", () => {
    const typing = { ...PHONE, height: 480 };
    expect(after(PHONE)).toBe(false);
    expect(after(PHONE, typing)).toBe(true);
    expect(after(PHONE, typing, PHONE)).toBe(false);
  });

  it("isn't when only the browser's toolbar comes back", () => {
    expect(after(PHONE, { ...PHONE, height: 783 })).toBe(false);
  });

  it("isn't when the phone is turned on its side", () => {
    expect(after(PHONE, { width: 839, height: 412 })).toBe(false);
  });
});
