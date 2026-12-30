import { useMemo, useSyncExternalStore } from "react";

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
