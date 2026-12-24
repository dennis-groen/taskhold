import {
  useImperativeHandle,
  useRef,
  type ChangeEvent,
  type ComponentProps,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { cn } from "cn";

import { Textarea } from "@/components/ui/textarea";

function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
  // While composing (Japanese, say), Enter picks a word
  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
  event.preventDefault();
  event.currentTarget.form?.requestSubmit();
}

/**
 * The name of a chore or to-do: one line of text that wraps, so a long name can be read while it's
 * typed. Enter submits the form, and pasted line breaks become spaces. `big` is the add sheet's
 * title, which steps down a size once it's long; otherwise it looks like the other fields. It says
 * so when a name is as long as it can be, or the end of a longer one would go missing unseen.
 */
export function NameField({
  value,
  onChange,
  big = false,
  inputRef,
  placeholder,
  maxLength,
  ...props
}: Omit<
  ComponentProps<"textarea">,
  "value" | "onChange" | "onKeyDown" | "className" | "rows" | "ref"
> & {
  value: string;
  onChange: (value: string) => void;
  big?: boolean;
  inputRef?: RefObject<HTMLElement | null>;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle<HTMLElement | null, HTMLElement | null>(inputRef, () => field.current);

  function change(event: ChangeEvent<HTMLTextAreaElement>) {
    const { nativeEvent, target } = event;
    // Some phone keyboards put the line break in without an Enter key press
    if ("inputType" in nativeEvent && nativeEvent.inputType === "insertLineBreak") {
      target.form?.requestSubmit();
      return;
    }
    onChange(target.value.replaceAll(/\s*[\r\n]+\s*/g, " "));
  }

  const Field = big ? "textarea" : Textarea;
  const text = big
    ? cn(
        "min-h-11 leading-tight font-[850] tracking-[-0.02em] [font-stretch:118%]",
        value.length > 24 ? "text-2xl" : "text-[2rem]",
      )
    : "min-h-12 px-4 py-[11px] text-base leading-6 md:text-base";
  return (
    <span className="grid">
      <Field
        ref={field}
        rows={1}
        autoComplete="off"
        enterKeyHint="done"
        value={value}
        placeholder={placeholder}
        maxLength={maxLength}
        onChange={change}
        onKeyDown={keyDown}
        {...props}
        className={cn(
          "col-start-1 row-start-1 w-full resize-none overflow-hidden",
          big ? "bg-transparent outline-none placeholder:text-muted-foreground/50" : "rounded-xl",
          text,
        )}
      />
      {/* The same words underneath set the height, as Safari's fields can't size themselves */}
      <span
        aria-hidden
        className={cn(
          "invisible col-start-1 row-start-1 min-w-0 wrap-break-word whitespace-pre-wrap",
          !big && "border",
          text,
        )}
      >
        {`${value || placeholder} `}
      </span>
      {/* Always there, so it's read out when it fills */}
      <span aria-live="polite" className="text-sm text-muted-foreground">
        {maxLength !== undefined && value.length >= maxLength && (
          <span className="block pt-1.5">
            That's the most a name can hold: {maxLength} letters.
          </span>
        )}
      </span>
    </span>
  );
}
