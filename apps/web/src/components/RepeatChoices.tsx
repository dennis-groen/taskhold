import { EveryStepper } from "@/components/EveryStepper.tsx";
import { FixedRepeatPicker } from "@/components/FixedRepeatPicker.tsx";
import { Choices } from "@/components/layout/AddSheet.tsx";
import { shortDate } from "@/lib/dates.ts";
import {
  MAX_EVERY,
  pickFixedUnit,
  pickKind,
  pickMonthlyOn,
  pickRepeat,
  repeatKind,
  type RepeatDraft,
} from "@/lib/repeat-and-due.ts";
import { repeatLabel, type FixedRepeatInput, type RepeatInput } from "@/lib/repeat-rules.ts";

/** Once, every so many days or weeks, or on set days, with what that means for the due date */
export function RepeatChoices({
  when,
  today,
  next,
  onChange,
}: {
  when: RepeatDraft;
  today: string;
  next: string;
  onChange: (when: RepeatDraft) => void;
}) {
  const { repeat, dueOn } = when;
  // The due date follows the rule picked (repeat-and-due.ts)
  const choose = (rule: RepeatInput) => onChange(pickRepeat(when, rule, today));
  const due = dueOn && `${next} ${dueOn === today ? "today, " : ""}${shortDate(dueOn)}.`;
  return (
    <div className="flex flex-col gap-3">
      <Choices
        label="Repeat"
        value={repeatKind(repeat)}
        options={[
          { value: "once", label: "Once" },
          { value: "every", label: "Every…" },
          { value: "fixed", label: "On set days" },
        ]}
        onChange={(kind) => onChange(pickKind(when, kind, today))}
      />
      {repeat?.kind === "fixed" && (
        <FixedRepeatPicker
          rule={repeat}
          onChange={choose}
          onUnit={(unit) => onChange(pickFixedUnit(when, unit, today))}
          onMonthlyOn={(on) => onChange(pickMonthlyOn(when, on, today))}
        />
      )}
      {repeat && repeat.kind !== "fixed" && <RollingRepeat repeat={repeat} onChange={choose} />}
      {/* Always there, so the date a change leads to is read out */}
      <p
        aria-live="polite"
        className={repeat ? "text-sm text-pretty text-muted-foreground" : "sr-only"}
      >
        {repeat && (
          <>
            {repeat.kind === "fixed"
              ? "It stays on its days."
              : `${repeatLabel(repeat)}, counted from the day it's marked done.`}{" "}
            {due}
          </>
        )}
      </p>
    </div>
  );
}

/** "Every [−] 2 [+] days | weeks", up to a year */
function RollingRepeat({
  repeat,
  onChange,
}: {
  repeat: Exclude<RepeatInput, FixedRepeatInput>;
  onChange: (repeat: RepeatInput) => void;
}) {
  const { every, unit } = repeat;
  const s = every === 1 ? "" : "s";
  return (
    <div className="flex items-center gap-2.5">
      <EveryStepper
        value={every}
        max={MAX_EVERY[unit]}
        unit={unit}
        onChange={(many) => onChange({ ...repeat, every: many })}
      />
      <Choices
        label="Unit"
        value={unit}
        options={[
          { value: "day", label: `day${s}` },
          { value: "week", label: `week${s}` },
        ]}
        onChange={(to) =>
          onChange({ kind: "rolling", unit: to, every: Math.min(every, MAX_EVERY[to]) })
        }
        className="min-w-0 flex-1"
      />
    </div>
  );
}
