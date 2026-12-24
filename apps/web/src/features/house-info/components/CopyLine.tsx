import type { ReactNode } from "react";

import { cn } from "cn";

import { CopyIcon, EyeIcon, EyeSlashIcon } from "@/components/icons.ts";
import { SHEET_ICON_BUTTON } from "@/components/layout/Sheet.tsx";
import { Button } from "@/components/ui/button";

import type { Entry } from "../house-info.api.ts";
import { useCopy } from "../use-copy.ts";
import { useShown } from "../use-shown.ts";

type Line = Entry["lines"][number];

// Longer than this, or on more than one line, a value is read rather than copied whole: it stays
// selectable text with a copy button beside it, so tapping to read it doesn't copy it. Dots have
// nothing to read, so a hidden line copies when tapped however long it is (a long password).
const SHORT = 60;

/**
 * One line of an entry: a heading over its value, and buttons beside them. A short line copies when
 * it's tapped anywhere left of its buttons, and says "Copied" beside its heading, without a toast;
 * a long one (a note) is text to read and select, with a copy button. A sensitive line shows as
 * dots until its Show button is tapped, and copies without being shown.
 */
export function CopyLine({
  line,
  name = line.label,
  heading,
  headingIsValue = false,
  aside,
  children,
}: {
  line: Line;
  /** What its buttons call it, clear without the card around it: "Front door code" */
  name?: string;
  /** Over the value in place of the line's label: the card's title */
  heading?: ReactNode;
  /** The heading says the value already, so it's shown once: a network's name */
  headingIsValue?: boolean;
  /** Quiet words after the heading */
  aside?: string | null;
  /** Buttons after the line's own: Call, the pencil */
  children?: ReactNode;
}) {
  const [shown, setShown] = useShown();
  const { copied, copy } = useCopy(line.value);
  const hidden = line.sensitive && !shown;
  const long = !hidden && (line.value.length > SHORT || line.value.includes("\n"));
  const status = copied && (
    <span aria-hidden className={cn("text-[0.8125rem] font-[650]", COPY_STATUS[copied].tone)}>
      {COPY_STATUS[copied].shown}
    </span>
  );
  const value = <Value hidden={hidden}>{line.value}</Value>;

  return (
    <div>
      <div className="flex items-center gap-1">
        <div className="relative flex min-h-11 min-w-0 flex-1 flex-col justify-center py-1.5">
          <div className="flex flex-wrap items-baseline gap-x-2">
            {heading ?? (
              <span aria-hidden className="text-[0.8125rem] font-[650] text-muted-foreground">
                {line.label}
              </span>
            )}
            {aside && <span className="text-sm text-muted-foreground">{aside}</span>}
            {status}
          </div>
          {!long && (
            // Reaches over the heading too, so the whole left of the row takes the tap
            <button
              type="button"
              onClick={() => void copy()}
              className="block w-full text-left text-[1.0625rem] leading-6 font-[550] tabular-nums outline-none after:absolute after:-inset-x-2 after:inset-y-0 after:rounded-lg after:transition-[background-color] after:duration-150 hover:after:bg-foreground/4 focus-visible:after:ring-3 focus-visible:after:ring-ring/80 active:after:bg-foreground/8"
            >
              <span className="sr-only">Copy {name}: </span>
              {headingIsValue ? <span className="sr-only">{line.value}</span> : value}
            </button>
          )}
        </div>
        {line.sensitive && <RevealButton name={name} shown={shown} onShow={setShown} />}
        {long && (
          <button
            type="button"
            aria-label={`Copy ${name}`}
            onClick={() => void copy()}
            className={SHEET_ICON_BUTTON}
          >
            <CopyIcon weight="bold" className="size-5" />
          </button>
        )}
        {children}
      </div>
      {/* A long line reads across the whole card, under its buttons */}
      {long && <div className="pr-2 pb-1.5 text-base">{value}</div>}
      {/* Said once after a copy; "Copied" going away again isn't news */}
      <span className="sr-only" aria-live="polite">
        {copied && COPY_STATUS[copied].said(name)}
      </span>
    </div>
  );
}

/** The value, or dots in its place */
function Value({ hidden, children }: { hidden: boolean; children: string }) {
  if (!hidden) return <span className="block break-words whitespace-pre-wrap">{children}</span>;
  return (
    <>
      <span aria-hidden className="block tracking-[0.2em]">
        ••••••••
      </span>
      <span className="sr-only">hidden</span>
    </>
  );
}

/** Shows a hidden value and hides it again: an eye with its word, so it reads as the way in */
export function RevealButton({
  name,
  shown,
  onShow,
}: {
  name: string;
  shown: boolean;
  onShow: (shown: boolean) => void;
}) {
  const RevealIcon = shown ? EyeSlashIcon : EyeIcon;
  return (
    <Button variant="soft" size="lg" className="gap-1.5 px-3" onClick={() => onShow(!shown)}>
      <RevealIcon aria-hidden weight="bold" />
      {shown ? "Hide" : "Show"}
      <span className="sr-only"> {name}</span>
    </Button>
  );
}

/** What a line says beside its heading after a copy, and to a screen reader */
const COPY_STATUS = {
  copied: { shown: "Copied", tone: "text-area-fg", said: (name: string) => `${name} copied` },
  failed: {
    shown: "Couldn't copy",
    tone: "text-destructive",
    said: (name: string) => `Couldn't copy ${name}`,
  },
};
