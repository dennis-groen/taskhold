import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";

import { createToasts } from "./toasts.ts";

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe("toasts on a phone", () => {
  it("shows one at a time, and closes it by itself after a while", () => {
    const toasts = createToasts();
    const closed = jest.fn();

    toasts.show({ kind: "notice", message: "List saved", onClose: closed });
    expect(toasts.current()?.message).toBe("List saved");

    jest.advanceTimersByTime(4_000);
    expect(toasts.current()).toBeNull();
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it("closes the one that's showing when another comes, and gives the new one its full time", () => {
    const toasts = createToasts();
    const closed = jest.fn();
    toasts.show({ kind: "notice", message: "First", onClose: closed });
    jest.advanceTimersByTime(3_000);

    toasts.show({ kind: "notice", message: "Second" });
    expect(closed).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(3_000);
    expect(toasts.current()?.message).toBe("Second");
  });

  it("runs the action once, without also counting as closed", () => {
    const toasts = createToasts();
    const closed = jest.fn();
    const undo = jest.fn();
    toasts.show({
      kind: "action",
      message: "Cleared",
      action: { label: "Undo", onClick: undo },
      onClose: closed,
    });

    toasts.act();
    toasts.act();
    jest.runAllTimers();

    expect(undo).toHaveBeenCalledTimes(1);
    expect(closed).not.toHaveBeenCalled();
    expect(toasts.current()).toBeNull();
  });
});
