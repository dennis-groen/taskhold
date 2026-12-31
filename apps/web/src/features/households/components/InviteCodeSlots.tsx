import type { MouseEvent, Ref } from "react";

import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import {
  INVITE_CODE_LENGTH,
  INVITE_CODE_PATTERN,
  extractInviteCode,
} from "@taskhold/core/features/households/invite-code.ts";
import { cn } from "cn";

export function InviteCodeSlots({
  id,
  value,
  onChange,
  readOnly,
  invalid,
  reveal,
  inputRef,
  describedBy,
}: {
  id: string;
  value: string;
  onChange?: (value: string) => void;
  readOnly?: boolean;
  invalid?: boolean;
  reveal?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  describedBy?: string;
}) {
  const slot = (index: number) => (
    <InputOTPSlot
      key={index}
      index={index}
      aria-invalid={invalid || undefined}
      className={cn(
        "h-14 w-auto min-w-0 flex-1 rounded-[10px] border-2 border-transparent bg-muted text-xl font-[800] tabular-nums [font-stretch:125%] first:rounded-l-[10px] first:border-l-2 last:rounded-r-[10px] dark:bg-muted min-[24rem]:text-2xl sm:h-16 sm:text-[1.75rem]",
        !readOnly && "border border-input first:border-l",
        reveal &&
          "animate-in duration-500 ease-out fade-in fill-mode-both slide-in-from-bottom-2 motion-reduce:animate-none",
      )}
      style={reveal ? { animationDelay: `${150 + index * 70}ms` } : undefined}
    />
  );

  return (
    <InputOTP
      ref={inputRef}
      id={id}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      onClick={readOnly ? undefined : pickTappedCell}
      value={value}
      onChange={(next) => onChange?.(next.toUpperCase())}
      maxLength={INVITE_CODE_LENGTH}
      pattern={INVITE_CODE_PATTERN}
      pasteTransformer={extractInviteCode}
      readOnly={readOnly}
      inputMode="text"
      autoCapitalize="characters"
      autoComplete="off"
      containerClassName="flex w-full max-w-[26rem] items-center gap-1.5"
    >
      <InputOTPGroup className="flex-1 gap-1.5">{[0, 1, 2, 3].map(slot)}</InputOTPGroup>
      <InputOTPSeparator className="w-1.5 [&_svg]:hidden" />
      <InputOTPGroup className="flex-1 gap-1.5">{[4, 5, 6, 7].map(slot)}</InputOTPGroup>
    </InputOTP>
  );
}

function pickTappedCell(event: MouseEvent<HTMLInputElement>) {
  const input = event.currentTarget;
  const cells = input
    .closest("[data-input-otp-container]")
    ?.querySelectorAll("[data-slot='input-otp-slot']");
  const tapped = [...(cells ?? [])].findIndex((cell) => {
    const { left, right } = cell.getBoundingClientRect();
    return event.clientX >= left && event.clientX <= right;
  });
  if (tapped >= 0 && tapped < input.value.length) input.setSelectionRange(tapped, tapped + 1);
}
