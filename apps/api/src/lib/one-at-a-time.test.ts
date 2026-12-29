import { describe, expect, it } from "vitest";

import { deferred } from "../../test/deferred.ts";
import { oneAtATime } from "./one-at-a-time.ts";

describe("oneAtATime", () => {
  it("runs work for one key in order, and other keys alongside it", async () => {
    const log: string[] = [];
    const otherKeyDone = deferred();
    const step = (name: string, until?: Promise<void>) => async () => {
      log.push(`start ${name}`);
      await until;
      log.push(`end ${name}`);
      return name;
    };

    const results = await Promise.all([
      // Ends only once b1 has, so this would never finish if other keys waited for it
      oneAtATime("a", step("a1", otherKeyDone.promise)),
      oneAtATime("a", step("a2")),
      oneAtATime("b", step("b1")).finally(otherKeyDone.resolve),
    ]);

    expect(results).toEqual(["a1", "a2", "b1"]);
    expect(log.indexOf("start a2")).toBeGreaterThan(log.indexOf("end a1"));
    expect(log.indexOf("end b1")).toBeLessThan(log.indexOf("end a1"));
  });

  it("carries on with the next work when one fails", async () => {
    const failed = oneAtATime("c", async () => {
      throw new Error("nope");
    });
    const next = oneAtATime("c", async () => "next");

    await expect(failed).rejects.toThrow("nope");
    await expect(next).resolves.toBe("next");
  });
});
