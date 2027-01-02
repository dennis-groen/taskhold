import { useTimedValue } from "@/lib/use-timed-value.ts";

const COPIED_FOR_MS = 1500;

export function useCopy(value: string): {
  copied: "copied" | "failed" | null;
  copy: () => Promise<void>;
} {
  const copied = useTimedValue<"copied" | "failed">(COPIED_FOR_MS);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      copied.show("copied");
    } catch {
      copied.show("failed");
    }
  };
  return { copied: copied.value, copy };
}
