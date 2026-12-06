import { useEffect, useState } from "react";

import { cn } from "cn";

import { CopyIcon, EyeIcon, EyeSlashIcon, PhoneIcon } from "@/components/icons.ts";
import { SHEET_ICON_BUTTON } from "@/components/layout/Sheet.tsx";

import type { Entry } from "../house-info.api.ts";
import { m } from "@/paraglide/messages.js";

type Line = Entry["lines"][number];

const COPIED_FOR_MS = 1500;

// Longer than this, or on more than one line, a value is read rather than copied whole: it stays
// selectable text with a copy button beside it, so tapping to read it doesn't copy it. Dots have
// nothing to read, so a hidden line copies when tapped however long it is (a long password).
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
  const long = !hidden && (line.value.length > SHORT || line.value.includes("\n"));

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
      <span className="sr-only">{m.house_info_hidden()}</span>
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
          aria-label={m.house_info_show_line({ label: line.label })}
          aria-pressed={shown}
          onClick={() => setShown(!shown)}
          className={SHEET_ICON_BUTTON}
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
          aria-label={m.house_info_copy_line({ label: line.label })}
          onClick={() => void copy()}
          className={SHEET_ICON_BUTTON}
        >
          <CopyIcon weight="bold" className="size-5" />
        </button>
      )}
      {call && (
        <a href={`tel:${call.replaceAll(/[^0-9+*#]/g, "")}`} className={SHEET_ICON_BUTTON}>
          <PhoneIcon weight="bold" aria-hidden className="size-5" />
          <span className="sr-only">{m.house_info_call({ number: call })}</span>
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
        <span className="sr-only">{m.house_info_copy_line_prefix({ label: line.label })}</span>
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
  copied: {
    shown: m.house_info_copied(),
    tone: "text-area-fg",
    said: (label: string) => m.house_info_label_copied({ label }),
  },
  failed: {
    shown: m.house_info_copy_failed(),
    tone: "text-destructive",
    said: (label: string) => m.house_info_label_copy_failed({ label }),
  },
};
