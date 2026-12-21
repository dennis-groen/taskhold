import { useId, type ReactNode } from "react";

import { CheckIcon } from "@/components/icons.ts";
import { cn } from "cn";

export type PictureChoice<T extends string> = { value: T; label: string; picture: ReactNode };

/**
 * One choice out of a few, each shown as a picture of what it does with its name underneath. Radio
 * buttons underneath, so arrow keys move between them and screen readers hear "1 of 3".
 */
export function PictureChoices<T extends string>({
  legend,
  choices,
  value,
  onChange,
}: {
  /** What is being chosen, for screen readers: the heading above says it on screen */
  legend: string;
  choices: readonly PictureChoice<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="flex gap-3">
      <legend className="sr-only">{legend}</legend>
      {choices.map((choice) => (
        <label
          key={choice.value}
          className="group/choice relative flex min-w-0 flex-1 cursor-pointer flex-col items-center gap-2 select-none"
        >
          <input
            type="radio"
            name={name}
            value={choice.value}
            checked={choice.value === value}
            onChange={() => onChange(choice.value)}
            className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0"
          />
          {/* The ring of the one picked sits a hair outside its picture, so it never covers it */}
          <span
            aria-hidden
            className={cn(
              "block w-full rounded-[18px] p-[3px] ring-2 ring-transparent transition-[box-shadow,scale] duration-200 ease-(--ease-out) ring-inset",
              "group-active/choice:scale-[0.98] motion-reduce:group-active/choice:scale-100",
              "peer-checked:ring-area-fg peer-focus-visible:outline-3 peer-focus-visible:outline-offset-1 peer-focus-visible:outline-ring/80",
            )}
          >
            <span className="block overflow-hidden rounded-[15px] border border-border">
              {choice.picture}
            </span>
          </span>
          <span className="flex items-center gap-1.5 text-[0.9375rem] leading-5 font-semibold text-muted-foreground peer-checked:text-foreground">
            <span
              aria-hidden
              className="grid size-[1.125rem] shrink-0 place-items-center rounded-full border-2 border-line-strong text-transparent group-has-checked/choice:border-area-tab group-has-checked/choice:bg-area-tab group-has-checked/choice:text-area-tab-on"
            >
              <CheckIcon weight="bold" className="size-3" />
            </span>
            {choice.label}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
