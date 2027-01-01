import { describe, expect, it } from "@jest/globals";

import { phoneStorage } from "./phone-storage.ts";

function keyValueStore() {
  const items = new Map<string, string>();
  return {
    getItemSync: (key: string) => items.get(key) ?? null,
    setItemSync: (key: string, value: string) => void items.set(key, value),
    removeItemSync: (key: string) => items.delete(key),
  };
}

function fail(): never {
  throw new Error("database or disk is full");
}

function broken() {
  return { getItemSync: fail, setItemSync: fail, removeItemSync: fail };
}

describe("the phone's storage", () => {
  it("keeps what's written until it's removed", () => {
    const storage = phoneStorage(keyValueStore());

    expect(storage.read("list")).toBeNull();
    expect(storage.write("list", "milk")).toBe(true);
    expect(storage.read("list")).toBe("milk");
    storage.remove("list");
    expect(storage.read("list")).toBeNull();
  });

  it("says when something couldn't be kept, instead of taking the app down", () => {
    const storage = phoneStorage(broken());

    expect(storage.write("list", "milk")).toBe(false);
    expect(storage.read("list")).toBeNull();
    expect(() => storage.remove("list")).not.toThrow();
  });
});
