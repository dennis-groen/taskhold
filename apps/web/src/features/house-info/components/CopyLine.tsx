import { useEffect, useState } from "react";

import { cn } from "cn";

import { EyeIcon, EyeSlashIcon, PhoneIcon } from "@/components/icons.ts";

import type { Entry } from "../house-info.api.ts";

type Line = Entry["lines"][number];

const COPIED_FOR_MS = 1500;

/**
 * One line of an entry: tapping it copies it and says "Copied" in its place, without a toast. A
 * sensitive line shows as dots until its eye is tapped, and copies without being shown. `call` is
 * a number to ring from the phone button beside it.
 */
export function CopyLine({ line, call }: { line: Line; call?: string }) {
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState<"copied" | "failed" | null>(null);
  const hidden = line.sensitive && !shown;

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(null), COPIED_FOR_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(line.value);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => void copy()}
        className="-mx-2 min-h-11 min-w-0 flex-1 rounded-lg px-2 py-1 text-left outline-none transition-[background-color] duration-150 hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/80 active:bg-muted"
      >
        <span className="sr-only">Copy </span>
        <span
          aria-live="polite"
          className={cn(
            "block text-[0.8125rem] font-[650]",
            copied === "copied" ? "text-area-fg" : "text-muted-foreground",
          )}
        >
          {copied === "copied" ? "Copied" : copied === "failed" ? "Couldn't copy" : line.label}
        </span>
        {hidden ? (
          <>
            <span aria-hidden className="block text-base tracking-[0.2em]">
              ••••••••
            </span>
            <span className="sr-only">, hidden</span>
          </>
        ) : (
          <span className="block text-base break-words whitespace-pre-wrap">{line.value}</span>
        )}
      </button>
      {line.sensitive && (
        <button
          type="button"
          aria-label={shown ? `Hide ${line.label}` : `Show ${line.label}`}
          aria-pressed={shown}
          onClick={() => setShown(!shown)}
          className={ROUND_BUTTON}
        >
          {shown ? (
            <EyeSlashIcon weight="bold" className="size-5" />
          ) : (
            <EyeIcon weight="bold" className="size-5" />
          )}
        </button>
      )}
      {call && (
        <a href={`tel:${call.replaceAll(/[^0-9+*#]/g, "")}`} className={ROUND_BUTTON}>
          <PhoneIcon weight="bold" aria-hidden className="size-5" />
          <span className="sr-only">Call {call}</span>
        </a>
      )}
    </div>
  );
}

const ROUND_BUTTON =
  "grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-[background-color,scale] duration-150 ease-(--ease-out) hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/80 active:scale-[0.92] motion-reduce:active:scale-100";
