import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

import { addTarget, targetList } from "./add-target.ts";

const kept = vi.hoisted(() => new Map<string, string>());
vi.mock("@/lib/device-storage.ts", () => ({
  readStorage: (key: string) => kept.get(key) ?? null,
  writeStorage: (key: string, value: string) => {
    kept.set(key, value);
    return true;
  },
}));

afterEach(() => kept.clear());

describe("the list the overview adds to", () => {
  const lists = [{ id: "groceries" }, { id: "chemist" }];

  it("is the one picked last on this device, the next time the app opens too", () => {
    const changed = vi.fn<() => void>();
    const target = addTarget(new QueryClient());
    target.subscribe(changed);
    target.pick("chemist");
    expect(changed).toHaveBeenCalledOnce();
    expect(targetList(lists, target.picked())?.id).toBe("chemist");
    expect(addTarget(new QueryClient()).picked()).toBe("chemist");
  });

  it("is the first when none was picked, or the one picked is gone", () => {
    expect(targetList(lists, null)?.id).toBe("groceries");
    expect(targetList(lists, "deleted")?.id).toBe("groceries");
    expect(targetList([], "deleted")).toBeUndefined();
  });
});
