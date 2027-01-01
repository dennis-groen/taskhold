import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { focusManager, onlineManager } from "@tanstack/react-query";

import { followPhone } from "./follow-phone.ts";

const notFollowed = () => {};

function phone({ connected = true }: { connected?: boolean } = {}) {
  let tellNetwork: (isConnected: boolean | undefined) => void = notFollowed;
  let tellFront: (inFront: boolean) => void = notFollowed;
  const save = jest.fn();
  followPhone({
    isConnected: () => Promise.resolve(connected),
    onConnectedChange: (listener) => {
      tellNetwork = listener;
      return () => {};
    },
    onFrontChange: (listener) => {
      tellFront = listener;
      return () => {};
    },
    save,
  });
  return {
    save,
    network: (isConnected: boolean | undefined) => tellNetwork(isConnected),
    front: (inFront: boolean) => tellFront(inFront),
  };
}

afterEach(() => {
  onlineManager.setOnline(true);
  focusManager.setFocused(undefined);
});

describe("following the phone", () => {
  it("knows at once when the app is opened without a connection", async () => {
    phone({ connected: false });
    await Promise.resolve();

    expect(onlineManager.isOnline()).toBe(false);
  });

  it("trusts what it hears over what it asked before that", async () => {
    const { network } = phone({ connected: true });

    network(false);
    await Promise.resolve();

    expect(onlineManager.isOnline()).toBe(false);
  });

  it("follows the connection, and takes one it can't tell about as working", () => {
    const { network } = phone();

    network(false);
    expect(onlineManager.isOnline()).toBe(false);
    network(undefined);
    expect(onlineManager.isOnline()).toBe(true);
  });

  it("saves what's on the phone when the app leaves the front, as Android may close it there", () => {
    const { front, save } = phone();

    front(false);
    expect(focusManager.isFocused()).toBe(false);
    expect(save).toHaveBeenCalledTimes(1);

    front(true);
    expect(focusManager.isFocused()).toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
  });
});
