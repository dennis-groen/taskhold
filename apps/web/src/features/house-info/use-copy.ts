import { useEffect, useState } from "react";

const COPIED_FOR_MS = 1500;

/** Copies `value`, and says for a moment how it went */
export function useCopy(value: string): {
  copied: "copied" | "failed" | null;
  copy: () => Promise<void>;
} {
  const [copied, setCopied] = useState<"copied" | "failed" | null>(null);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(null), COPIED_FOR_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
  };
  return { copied, copy };
}
