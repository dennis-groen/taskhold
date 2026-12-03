import { useEffect, useState } from "react";

import { cn } from "cn";

import { CopyIcon, EyeIcon, EyeSlashIcon, PhoneIcon } from "@/components/icons.ts";

import type { Entry } from "../house-info.api.ts";

type Line = Entry["lines"][number];

const COPIED_FOR_MS = 1500;

// Longer than this, or on more than one line, a value is read rather than copied whole: it stays
// selectable text with a copy button beside it, so tapping to read it doesn't copy it
const SHORT = 60;

/**
 * One line of an entry. A short line copies when tapped and says "Copied" in its label's place,
 * without a toast; a long one (a note) is text to read and select, with a copy button. A sensitive
 * line shows as dots until its eye is tapped, and copies without being shown. `call` is a number
 * to ring from the phone button beside it.
 */
export function CopyLine({ line, call }: { line: Line; call?: string }) {
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState<"copied" | "failed" | null>(null);
  const hidden = line.sensitive && !shown;
  const long = line.value.length > SHORT || line.value.includes("\n");

  // Shown means while you look: putting the phone away hides it again
  useEffect(() => {
    if (!shown) return undefined;
    const hide = () => {
      if (document.visibilityState === "hidden") setShown(false);
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [shown]);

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

  const status = copied ? COPY_STATUS[copied] : null;
  const label = (
    <span
      className={cn(
        "block text-[0.8125rem] font-[650]",
        status ? status.tone : "text-muted-foreground",
      )}
    >
      {status ? status.shown : line.label}
    </span>
  );
  const value = hidden ? (
    <>
      <span aria-hidden className="block text-base tracking-[0.2em]">
        ••••••••
      </span>
      <span className="sr-only">hidden</span>
    </>
  ) : (
    <span className="block text-base break-words whitespace-pre-wrap">{line.value}</span>
  );

  // Said once after a copy; the label going back to its name isn't news
  const announcement = (
    <span className="sr-only" aria-live="polite">
      {status ? status.said(line.label) : ""}
    </span>
  );
  const buttons = (
    <>
      {line.sensitive && (
        <button
          type="button"
          aria-label={`Show ${line.label}`}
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
      {long && (
        <button
          type="button"
          aria-label={`Copy ${line.label}`}
          onClick={() => void copy()}
          className={ROUND_BUTTON}
        >
          <CopyIcon weight="bold" className="size-5" />
        </button>
      )}
      {call && (
        <a href={`tel:${call.replaceAll(/[^0-9+*#]/g, "")}`} className={ROUND_BUTTON}>
          <PhoneIcon weight="bold" aria-hidden className="size-5" />
          <span className="sr-only">Call {call}</span>
        </a>
      )}
    </>
  );

  // A long line reads across the whole column, its buttons on the label's row above it
  if (long) {
    return (
      <div className="pb-1">
        <div className="flex items-center gap-1">
          {/* While it says "Copied", the announcement has said so already */}
          <span aria-hidden={status ? true : undefined} className="min-w-0 flex-1">
            {label}
          </span>
          {buttons}
        </div>
        <div className="pr-2">{value}</div>
        {announcement}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => void copy()}
        className="-ml-2 min-h-11 min-w-0 flex-1 rounded-lg px-2 py-1 text-left outline-none transition-[background-color] duration-150 hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/80 active:bg-muted"
      >
        {/* A name that stays put while the label says "Copied" */}
        <span className="sr-only">Copy {line.label}: </span>
        <span aria-hidden className="block">
          {label}
        </span>
        {value}
      </button>
      {buttons}
      {announcement}
    </div>
  );
}

/** What a line says in its label's place after a copy, and to a screen reader */
const COPY_STATUS = {
  copied: { shown: "Copied", tone: "text-area-fg", said: (label: string) => `${label} copied` },
  failed: {
    shown: "Couldn't copy",
    tone: "text-destructive",
    said: (label: string) => `Couldn't copy ${label}`,
  },
};

const ROUND_BUTTON =
  "grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground outline-none transition-[background-color,scale] duration-150 ease-(--ease-out) hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/80 active:scale-[0.92] active:bg-muted motion-reduce:active:scale-100";
