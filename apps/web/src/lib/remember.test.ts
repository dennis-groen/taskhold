import { describe, expect, it } from "vitest";

import { remember } from "./remember.ts";

/** Upper-cases, and keeps what it was asked to work out */
function counted(limit: number) {
  const worked: string[] = [];
  const shout = remember((text) => {
    worked.push(text);
    return text === "" ? undefined : text.toUpperCase();
  }, limit);
  return { shout, worked };
}

describe("remembering answers", () => {
  it("works each text out once, and gives each its own answer", () => {
    const { shout, worked } = counted(10);
    expect(["milk", "eggs", "milk", "eggs"].map(shout)).toEqual(["MILK", "EGGS", "MILK", "EGGS"]);
    expect(worked).toEqual(["milk", "eggs"]);
  });

  it("remembers an answer of undefined too", () => {
    const { shout, worked } = counted(10);
    expect([shout(""), shout("")]).toEqual([undefined, undefined]);
    expect(worked).toEqual([""]);
  });

  it("starts afresh past its limit, and still answers right", () => {
    const { shout, worked } = counted(2);
    expect(["a", "b", "b", "c", "a"].map(shout)).toEqual(["A", "B", "B", "C", "A"]);
    expect(worked).toEqual(["a", "b", "c", "a"]);
  });
});
