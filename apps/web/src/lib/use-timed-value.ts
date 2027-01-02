import { useRef, useState } from "react";

export function useTimedValue<T>(durationMs: number): {
  value: T | null;
  show: (next: T) => void;
  clear: () => void;
} {
  const [value, setValue] = useState<T | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  function show(next: T) {
    setValue(next);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setValue(null), durationMs);
  }

  function clear() {
    clearTimeout(timerRef.current);
    setValue(null);
  }

  return { value, show, clear };
}
