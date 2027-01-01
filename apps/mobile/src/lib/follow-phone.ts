import { focusManager, onlineManager } from "@tanstack/react-query";

import type { FollowFront } from "./phone-live-stream.ts";

export type PhoneState = {
  isConnected: () => Promise<boolean | undefined>;
  onConnectedChange: (listener: (isConnected: boolean | undefined) => void) => () => void;
  onFrontChange: FollowFront;
  save: () => void;
};

export function followPhone({ isConnected, onConnectedChange, onFrontChange, save }: PhoneState) {
  let heard = false;
  onConnectedChange((connected) => {
    heard = true;
    setConnected(connected);
  });
  void isConnected().then(
    (connected) => {
      if (!heard) setConnected(connected);
    },
    () => {},
  );
  onFrontChange((inFront) => {
    focusManager.setFocused(inFront);
    if (!inFront) save();
  });
}

function setConnected(isConnected: boolean | undefined) {
  onlineManager.setOnline(isConnected !== false);
}
