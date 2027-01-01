import { focusManager, onlineManager, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

import { onSignedInChange } from "@taskhold/core/features/auth/viewer-check.ts";

import { openApp, type Opened } from "./open-app.ts";

const LOOK_AGAIN = Temporal.Duration.from({ seconds: 30 });

export type Reopen = (options?: { wait: boolean }) => Promise<void>;

export function useOpening(): { opened: Opened | null; reopen: Reopen } {
  const queryClient = useQueryClient();
  const [opened, setOpened] = useState<Opened | null>(null);
  const latest = useRef(0);

  const reopen = useCallback<Reopen>(
    async ({ wait } = { wait: false }) => {
      latest.current += 1;
      const attempt = latest.current;
      const next = await openApp(queryClient, { wait });
      if (attempt === latest.current) setOpened(next);
    },
    [queryClient],
  );

  useEffect(() => {
    void reopen();
    return onSignedInChange(() => void reopen());
  }, [reopen]);

  const incomplete = opened !== null && needsAnotherLook(opened);
  useEffect(() => {
    if (!incomplete) return () => {};
    const look = () => {
      if (focusManager.isFocused() && onlineManager.isOnline()) void reopen();
    };
    const stopOnline = onlineManager.subscribe(look);
    const stopFocus = focusManager.subscribe(look);
    const timer = setInterval(look, LOOK_AGAIN.total("milliseconds"));
    return () => {
      stopOnline();
      stopFocus();
      clearInterval(timer);
    };
  }, [incomplete, reopen]);

  return { opened, reopen };
}

function needsAnotherLook(opened: Opened): boolean {
  switch (opened.kind) {
    case "unreachable":
    case "no-household":
      return true;
    case "signed-out":
      return false;
    case "home":
      return opened.household.offline;
  }
}
