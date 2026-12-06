import { useId, useState, type FormEvent, type ReactNode, type RefObject } from "react";

import { FieldError } from "@/components/FieldError.tsx";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { today } from "@/lib/dates.ts";
import { youOrFirstName } from "@/lib/shared-with.ts";
import { useFieldErrors, type FieldErrors, type FieldProblem } from "@/lib/use-field-errors.ts";

import { fixedDueOn, weeklyAround } from "../chore-dates.ts";
import type { ChoreInput, FixedRepeatInput, RepeatInput } from "../chores.api.ts";
import { FixedDayChoices } from "./FixedDayChoices.tsx";
import { FixedRepeatPicker } from "./FixedRepeatPicker.tsx";
import { m } from "@/paraglide/messages.js";

export type Member = { id: string; name: string; image: string | null };

type RepeatChoice = "once" | "daily" | "weekly" | "custom" | "fixed";
type RollingUnit = "day" | "week";

const REPEAT_CHOICES: { choice: RepeatChoice; label: string }[] = [
  { choice: "once", label: m.chores_repeat_once() },
  { choice: "daily", label: m.chores_repeat_daily() },
  { choice: "weekly", label: m.chores_repeat_weekly() },
  { choice: "custom", label: m.chores_repeat_custom() },
  { choice: "fixed", label: m.chores_repeat_fixed() },
];

function choiceFor(repeat: RepeatInput | null): RepeatChoice {
  if (!repeat) return "once";
  if (repeat.kind === "fixed") return "fixed";
  if (repeat.every === 1) return repeat.unit === "day" ? "daily" : "weekly";
  return "custom";
}

/** A new chore starts weekly from today, with nobody assigned: the most common kind */
const NEW_CHORE: ChoreInput = {
  name: "",
  repeat: { kind: "rolling", every: 1, unit: "week" },
  dueOn: null,
  assigneeId: null,
};

/** What the repeat fields start at, with sensible values for the kinds `initial` isn't */
function startingValues(initial: ChoreInput): {
  every: string;
  unit: RollingUnit;
  dueOn: string;
  fixed: FixedRepeatInput;
} {
  const rolling = initial.repeat?.kind === "fixed" ? null : initial.repeat;
  const dueOn = initial.dueOn ?? (initial.repeat ? today() : "");
  return {
    every: String(rolling?.every ?? 2),
    unit: rolling?.unit ?? "week",
    dueOn,
    fixed: initial.repeat?.kind === "fixed" ? initial.repeat : weeklyAround(dueOn || today()),
  };
}

/**
 * Name, how often, when it's next due and who it's for. Used to add a chore and to change one.
 * `onSubmit` throws when saving fails; the form shows the API's message and keeps what was typed.
 */
export function ChoreForm({
  initial = NEW_CHORE,
  members,
  viewerId,
  submitLabel,
  formRef,
  onSubmit,
  footer,
}: {
  initial?: ChoreInput;
  members: Member[];
  viewerId: string;
  submitLabel: string;
  /** For the sheet to put focus in when the form opens (lib/form-focus.ts) */
  formRef?: RefObject<HTMLFormElement | null>;
  onSubmit: (input: ChoreInput) => void;
  /** Extra actions next to the submit button, e.g. Delete */
  footer?: ReactNode;
}) {
  const ids = { name: useId(), due: useId(), every: useId() };
  const [name, setName] = useState(initial.name);
  const [choice, setChoice] = useState(choiceFor(initial.repeat));
  const [start] = useState(() => startingValues(initial));
  const [every, setEvery] = useState(start.every);
  const [unit, setUnit] = useState(start.unit);
  const [dueOn, setDueOn] = useState(start.dueOn);
  const [fixed, setFixed] = useState(start.fixed);
  const [assigneeId, setAssigneeId] = useState(initial.assigneeId);
  const errors = useFieldErrors<ChoreField>();

  const repeat = repeatFor(choice, fixed, every, unit);

  function pickRepeat(next: RepeatChoice) {
    setChoice(next);
    // Switching to fixed days starts on the first of them from today
    if (next === "fixed") setDueOn(fixedDueOn(fixed, null, today()));
    // Repeating chores always have a next due date
    else if (next !== "once" && !dueOn) setDueOn(today());
  }

  function pickFixed(rule: FixedRepeatInput) {
    setFixed(rule);
    setDueOn(fixedDueOn(rule, dueOn || null, today()));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = whatsMissing(name, repeat, dueOn);
    if (problem !== null) {
      errors.show(problem, event.currentTarget.querySelector(`[name="${problem.field}"]`));
      return;
    }
    // Shows straight away; a failure shows as a notice (see chores.changes.ts)
    onSubmit({ name: name.trim(), repeat, dueOn: dueOn || null, assigneeId });
  }

  return (
    <form
      ref={formRef}
      tabIndex={-1}
      noValidate
      onSubmit={submit}
      className="flex flex-col gap-6 outline-none"
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor={ids.name}>{m.chores_chore_label()}</Label>
        <Input
          id={ids.name}
          name="name"
          placeholder={m.chores_name_placeholder()}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            errors.clear();
          }}
          maxLength={60}
          autoComplete="off"
          {...errors.describe("name")}
          className="h-12 rounded-xl px-4 text-base md:text-base"
        />
        <FieldError error={errors.messageFor("name")} />
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold">{m.chores_repeats_legend()}</legend>
        <Chips>
          {REPEAT_CHOICES.map((option) => (
            <Chip
              key={option.choice}
              active={choice === option.choice}
              onClick={() => pickRepeat(option.choice)}
            >
              {option.label}
            </Chip>
          ))}
        </Chips>
        {choice === "custom" && (
          <div className="mt-2 flex items-center gap-2">
            <Label htmlFor={ids.every} className="font-normal">
              {m.chores_every_label()}
            </Label>
            <Input
              id={ids.every}
              name="every"
              type="number"
              inputMode="numeric"
              min={1}
              max={365}
              value={every}
              onChange={(event) => {
                setEvery(event.target.value);
                errors.clear();
              }}
              {...errors.describe("every")}
              className="h-10 w-20 text-base tabular-nums md:text-base"
            />
            <Chips>
              <Chip active={unit === "day"} onClick={() => setUnit("day")}>
                {m.chores_unit_days()}
              </Chip>
              <Chip active={unit === "week"} onClick={() => setUnit("week")}>
                {m.chores_unit_weeks()}
              </Chip>
            </Chips>
          </div>
        )}
        {choice === "custom" && <FieldError error={errors.messageFor("every")} className="mt-2" />}
        {choice === "fixed" && (
          <div className="mt-2">
            <FixedRepeatPicker rule={fixed} around={dueOn || today()} onChange={pickFixed} />
          </div>
        )}
      </fieldset>

      <DueField
        id={ids.due}
        repeat={repeat}
        dueOn={dueOn}
        errors={errors}
        onChange={(next) => {
          setDueOn(next);
          errors.clear();
        }}
      />

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">{m.chores_assigned_to()}</legend>
        <Chips>
          {members.map((member) => (
            <Chip
              key={member.id}
              active={assigneeId === member.id}
              onClick={() => setAssigneeId(member.id)}
            >
              <UserAvatar name={member.name} image={member.image} size="sm" />
              {youOrFirstName(member, viewerId)}
            </Chip>
          ))}
          <Chip active={assigneeId === null} onClick={() => setAssigneeId(null)}>
            {m.chores_anyone()}
          </Chip>
        </Chips>
      </fieldset>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="xl" className="flex-1">
          {submitLabel}
        </Button>
        {footer}
      </div>
    </form>
  );
}

function repeatFor(
  choice: RepeatChoice,
  fixed: FixedRepeatInput,
  every: string,
  unit: RollingUnit,
): RepeatInput | null {
  if (choice === "once") return null;
  if (choice === "fixed") return fixed;
  if (choice === "daily") return { kind: "rolling", every: 1, unit: "day" };
  if (choice === "weekly") return { kind: "rolling", every: 1, unit: "week" };
  return { kind: "rolling", every: Number(every), unit };
}

/**
 * Why the form can't be saved yet, or null. Checked here rather than by the browser, so the
 * message sits with the others.
 */
/** The fields a problem can be in; each input carries its name, so focus can find it */
type ChoreField = "name" | "every" | "due";

function whatsMissing(
  name: string,
  repeat: RepeatInput | null,
  dueOn: string,
): FieldProblem<ChoreField> | null {
  if (!name.trim()) return { field: "name", message: m.chores_name_missing() };
  if (repeat && !dueOn) return { field: "due", message: m.chores_due_missing() };
  if (repeat && repeat.kind !== "fixed" && !(Number.isInteger(repeat.every) && repeat.every >= 1)) {
    return {
      field: "every",
      message: repeat.unit === "week" ? m.chores_every_min_week() : m.chores_every_min_day(),
    };
  }
  return null;
}

/**
 * When it's next due: one of its days for a chore on set days, otherwise a date (which a one-off
 * chore can go without).
 */
function DueField({
  id,
  repeat,
  dueOn,
  errors,
  onChange,
}: {
  id: string;
  repeat: RepeatInput | null;
  dueOn: string;
  errors: FieldErrors<ChoreField>;
  onChange: (dueOn: string) => void;
}) {
  if (repeat?.kind === "fixed") {
    return (
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold">{m.chores_next_due_label()}</legend>
        <FixedDayChoices rule={repeat} value={dueOn || null} today={today()} onChange={onChange} />
        <FieldError error={errors.messageFor("due")} />
        <p className="text-sm text-muted-foreground">{m.chores_fixed_hint()}</p>
      </fieldset>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{repeat ? m.chores_next_due_label() : m.chores_due_label()}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          name="due"
          type="date"
          value={dueOn}
          required={repeat !== null}
          onChange={(event) => onChange(event.target.value)}
          {...errors.describe("due")}
          className="h-12 min-w-0 flex-1 rounded-xl px-4 text-base tabular-nums md:text-base"
        />
        {!repeat && dueOn && (
          <Button type="button" variant="ghost" size="xl" onClick={() => onChange("")}>
            {m.chores_no_date()}
          </Button>
        )}
      </div>
      <FieldError error={errors.messageFor("due")} />
      {repeat && (
        <p className="text-sm text-muted-foreground">
          {repeat.unit === "week"
            ? m.chores_rolling_hint_week({ count: repeat.every })
            : m.chores_rolling_hint_day({ count: repeat.every })}
        </p>
      )}
    </div>
  );
}

function Chips({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="chip"
      aria-pressed={active}
      onClick={onClick}
      className="has-data-[slot=avatar]:pl-1.5"
    >
      {children}
    </Button>
  );
}
