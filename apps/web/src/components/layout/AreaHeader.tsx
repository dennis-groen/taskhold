import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import { CheckIcon } from "@/components/icons.ts";
import { cn } from "cn";

import { SlabTitle } from "./SlabTitle.tsx";

export function AreaHeader({
  title,
  meta,
  scene,
  right,
  cheer = 0,
}: {
  title: string;
  meta?: ReactNode;
  scene?: ReactNode;
  right?: ReactNode;
  cheer?: number;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const folded = useScrolledPast(titleRef);

  return (
    <>
      <header className="relative -mx-4 overflow-clip rounded-b-[28px] bg-area pt-[env(safe-area-inset-top)] text-area-on sm:mx-0 sm:rounded-[28px] sm:pt-0">
        <Cheer count={cheer} />
        <div className="flex min-h-[3.375rem] items-end gap-2 pt-1.5 pr-4 pl-5 sm:min-h-[4.25rem] sm:pt-5">
          <SlabTitle ref={titleRef} title={title} />
          {right && <div className="flex shrink-0 items-center gap-2 pb-1">{right}</div>}
        </div>
        {meta && (
          <p className="flex flex-wrap items-baseline gap-x-[1.125rem] gap-y-1 px-5 pt-2 pb-3 text-[0.9375rem] font-medium">
            {meta}
          </p>
        )}
        {scene && (
          <div
            key={cheer}
            data-folded={folded || undefined}
            className="transition-opacity duration-200 data-folded:opacity-0 short:hidden"
          >
            {scene}
          </div>
        )}
        <div className={cn("h-1.5", scene && "hidden short:block")} />
      </header>

      <div
        aria-hidden
        data-folded={folded || undefined}
        className="pointer-events-none fixed inset-x-0 top-0 z-20 -translate-y-full rounded-b-[22px] bg-area pt-[env(safe-area-inset-top)] text-area-on opacity-0 transition-[translate,opacity] duration-200 ease-(--ease-out) data-folded:translate-y-0 data-folded:opacity-100 motion-reduce:translate-y-0 sm:bg-transparent sm:px-6 sm:pt-0 lg:left-64 lg:px-8"
      >
        <div className="mx-auto flex h-[3.25rem] items-center px-5 sm:h-[calc(3.25rem+env(safe-area-inset-top))] sm:max-w-[calc(var(--page-max)-3rem)] sm:rounded-b-[22px] sm:bg-area sm:pt-[env(safe-area-inset-top)] lg:max-w-[calc(var(--page-max)-4rem)]">
          <span className="truncate text-[1.3125rem] font-[820] tracking-[-0.02em] [font-stretch:125%]">
            {title}
          </span>
        </div>
      </div>
    </>
  );
}

export function Segments<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string; count?: number }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="flex rounded-[14px] bg-black/20 p-[3px]">
      <legend className="sr-only">{label}</legend>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(option.value)}
            className={cn(
              "relative flex h-[38px] min-w-11 items-center gap-1.5 rounded-[11px] px-3.5 text-[0.9375rem] font-[650] outline-none transition-[background-color,color,scale] duration-150 ease-(--ease-out) after:absolute after:inset-x-0 after:-inset-y-[3px] focus-visible:ring-3 focus-visible:ring-area-on/70 active:scale-[0.96] motion-reduce:active:scale-100",
              on ? "bg-area-on text-area" : "text-area-on",
            )}
          >
            {option.label}
            {option.count !== undefined && option.count > 0 && (
              <i
                className={cn(
                  "grid h-5 min-w-5 place-items-center rounded-full px-[5px] text-xs font-[800] not-italic tabular-nums",
                  on ? "bg-area text-area-on" : "bg-area-on text-area",
                )}
              >
                {option.count}
              </i>
            )}
          </button>
        );
      })}
    </fieldset>
  );
}

export function Count({ value, children }: { value: number; children: ReactNode }) {
  return (
    <span>
      <b className="text-count mr-[5px] text-xl">{value}</b>
      {children}
    </span>
  );
}

const MAX_SEGMENTS = 24;

export function Meter({
  done,
  total,
  asBar = false,
  className,
}: {
  done: number;
  total: number;
  asBar?: boolean;
  className?: string;
}) {
  const label = `${done} of ${total} done`;
  if (asBar || total > MAX_SEGMENTS) {
    return (
      <div className={cn("flex", className)}>
        <span className="sr-only">{label}</span>
        <div
          aria-hidden
          className="relative h-2 flex-1 overflow-hidden rounded-[2px] bg-current/28"
        >
          <div
            className="absolute inset-y-0 left-0 bg-current transition-[width] duration-300 ease-(--ease-out) motion-reduce:transition-none"
            style={{ width: `${(done / total) * 100}%` }}
          />
        </div>
      </div>
    );
  }
  return (
    <div className={cn("flex gap-[3px]", className)}>
      <span className="sr-only">{label}</span>
      {Array.from({ length: total }, (_, index) => (
        <i
          key={index}
          aria-hidden
          className={cn(
            "h-2 flex-1 rounded-[2px] transition-colors duration-300 ease-(--ease-out)",
            index < done ? "bg-current" : "bg-current/28",
          )}
        />
      ))}
    </div>
  );
}

export function ProgressRing({ done, total }: { done: number; total: number }) {
  "use no memo";
  const left = total - done;
  const finished = total > 0 && left === 0;
  const ring = { d: "M26 4a22 22 0 0 1 0 44 22 22 0 0 1 0-44", pathLength: 1 };
  return (
    <span className="relative grid size-13 shrink-0 place-items-center text-area-fg">
      <svg aria-hidden viewBox="0 0 52 52" fill="none" strokeWidth="5" className="absolute inset-0">
        <path
          {...ring}
          className={
            finished ? "fill-area-tint" : total > 0 ? "stroke-muted" : "stroke-line-strong"
          }
          {...(total === 0 && { strokeWidth: 2, strokeDasharray: 0.03125 })}
        />
        {done > 0 && (
          <path
            {...ring}
            stroke="currentColor"
            strokeLinecap="round"
            strokeDasharray={`${done / total} 1`}
            className="transition-[stroke-dasharray] duration-300 motion-reduce:transition-none"
          />
        )}
      </svg>
      {finished ? (
        <CheckIcon aria-hidden weight="bold" className="relative size-6" />
      ) : (
        <b aria-hidden className={cn("text-count relative", left > 99 ? "text-sm" : "text-lg")}>
          {left}
        </b>
      )}
      <span className="sr-only">{left} to get</span>
    </span>
  );
}

function useScrolledPast(ref: RefObject<HTMLElement | null>) {
  const [past, setPast] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return () => {};
    const observer = new IntersectionObserver(
      ([entry]) =>
        setPast(entry !== undefined && !entry.isIntersecting && entry.boundingClientRect.top < 0),
      { threshold: 0 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return past;
}

export function CompactHeader({
  back,
  title,
  right,
  meta,
  meter,
  cheer = 0,
}: {
  back: ReactNode;
  title: string;
  right?: ReactNode;
  meta?: ReactNode;
  meter?: { done: number; total: number; yields?: boolean };
  cheer?: number;
}) {
  const ref = useStuckBottom();
  return (
    <header
      ref={ref}
      className="sticky -top-px z-20 -mx-4 rounded-b-[22px] bg-area pt-[env(safe-area-inset-top)] text-area-on sm:top-[calc(1rem+env(safe-area-inset-top))] sm:mx-0 sm:rounded-[22px] sm:pt-0 sm:before:pointer-events-none sm:before:absolute sm:before:inset-x-0 sm:before:top-0 sm:before:h-[22px] sm:before:rounded-t-[22px] sm:before:shadow-[0_0_0_60px_var(--canvas)] sm:before:[clip-path:inset(calc(-1rem-env(safe-area-inset-top))_-16px_1px)]"
    >
      <Cheer count={cheer} />
      <div className="flex h-[3.25rem] items-center gap-0.5 pr-4 pl-2">
        {back}
        <h1 className="min-w-0 flex-1 truncate pl-1.5 text-[1.3125rem] outline-none font-[820] tracking-[-0.02em] [font-stretch:125%]">
          {title}
        </h1>
        {right}
      </div>
      {(meta || meter) && (
        <div className="flex items-center gap-3.5 px-5 pb-3.5 text-sm font-medium whitespace-nowrap">
          {meta}
          {meter && meter.total > 0 && (
            <Meter
              done={meter.done}
              total={meter.total}
              asBar={meter.yields}
              className={cn("flex-1", meter.yields && "min-w-10 max-[24rem]:hidden")}
            />
          )}
        </div>
      )}
    </header>
  );
}

function useStuckBottom() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const header = ref.current;
    if (!header) return () => {};
    const root = document.documentElement;
    const sync = () => {
      const top = Number.parseFloat(getComputedStyle(header).top) || 0;
      root.style.setProperty("--compact-header-bottom", `${top + header.offsetHeight}px`);
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(header);
    const wide = window.matchMedia("(min-width: 64rem)");
    wide.addEventListener("change", sync);
    return () => {
      observer.disconnect();
      wide.removeEventListener("change", sync);
      root.style.removeProperty("--compact-header-bottom");
    };
  }, []);
  return ref;
}

function Cheer({ count }: { count: number }) {
  return count > 0 ? (
    <span
      key={count}
      aria-hidden
      className="cheer pointer-events-none absolute inset-0 rounded-[inherit]"
    />
  ) : null;
}
