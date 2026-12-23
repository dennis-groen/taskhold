import { useMemo, useSyncExternalStore } from "react";

/**
 * A URL an <img> can show for a blob, let go of when the blob or the component goes: the browser
 * holds the blob for as long as its URL lives. The URL is made on subscribing, so when React
 * subscribes twice (StrictMode in development) the image gets a new URL instead of keeping one
 * that's been let go of.
 */
export function useObjectUrl(blob: Blob | undefined): string | null {
  const store = useMemo(() => objectUrl(blob), [blob]);
  return useSyncExternalStore(store.subscribe, store.current);
}

function objectUrl(blob: Blob | undefined) {
  let url: string | null = null;
  return {
    current: () => url,
    subscribe: (onChange: () => void) => {
      if (!blob) return () => {};
      const made = URL.createObjectURL(blob);
      url = made;
      onChange();
      return () => {
        URL.revokeObjectURL(made);
        url = null;
      };
    },
  };
}
