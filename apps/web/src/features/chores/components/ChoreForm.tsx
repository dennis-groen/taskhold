import { useId, useState, type FormEvent, type ReactNode, type RefObject } from "react";

import { UserAvatar } from "@/components/UserAvatar.tsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { today } from "@/lib/dates.ts";
import { firstName } from "@/lib/shared-with.ts";

import { fixedDueOn, weeklyAround } from "../chore-dates.ts";
import type { ChoreInput, FixedRepeatInput, RepeatInput } from "../chores.api.ts";
import { FixedDayChoices } from "./FixedDayChoices.tsx";
import { FixedRepeatPicker } from "./FixedRepeatPicker.tsx";

export type Member = { id: string; name: string; image: string | null };

type RepeatChoice = "once" | "daily" | "weekly" | "custom" | "fixed";
type RollingUnit = "day" | "week";

const REPEAT_CHOICES: { choice: RepeatChoice; label: string }[] = [
  { choice: "once", label: "Once" },
  { choice: "daily", label: "Daily" },
  { choice: "weekly", label: "Weekly" },
  { choice: "custom", label: "Custom" },
  { choice: "fixed", label: "On set days" },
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

/**
 * Name, how often, when it's next due and who it's for. Used to add a chore and to change one.
 * `onSubmit` throws when saving fails; the form shows the API's message and keeps what was typed.
 */
export function ChoreForm({
  initial = NEW_CHORE,
  members,
  viewerId,
  submitLabel,
  nameRef,
  onSubmit,
  footer,
}: {
  initial?: ChoreInput;
  members: Member[];
  viewerId: string;
  submitLabel: string;
  /** Gets focus when the form opens */
  nameRef?: RefObject<HTMLInputElement | null>;
  onSubmit: (input: ChoreInput) => void;
  /** Extra actions next to the submit button, e.g. Delete */
  footer?: ReactNode;
}) {
  const ids = { name: useId(), due: useId(), every: useId() };
  const [name, setName] = useState(initial.name);
  const [choice, setChoice] = useState(() => choiceFor(initial.repeat));
  const rolling = initial.repeat?.kind === "fixed" ? null : initial.repeat;
  const [every, setEvery] = useState(String(rolling?.every ?? 2));
  const [unit, setUnit] = useState<RollingUnit>(rolling?.unit ?? "week");
  const [dueOn, setDueOn] = useState(initial.dueOn ?? (initial.repeat ? today() : ""));
  const [fixed, setFixed] = useState<FixedRepeatInput>(() =>
    initial.repeat?.kind === "fixed" ? initial.repeat : weeklyAround(dueOn || today()),
  );
  const [assigneeId, setAssigneeId] = useState(initial.assigneeId);
  const [error, setError] = useState<string | null>(null);

  const repeat: RepeatInput | null =
    choice === "once"
      ? null
      : choice === "fixed"
        ? fixed
        : choice === "daily"
          ? { kind: "rolling", every: 1, unit: "day" }
          : choice === "weekly"
            ? { kind: "rolling", every: 1, unit: "week" }
            : { kind: "rolling", every: Number(every), unit };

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
    if (!name.trim()) {
      setError("Give the chore a name.");
      nameRef?.current?.focus();
      return;
    }
    // Checked here rather than by the browser, so the message sits with the others
    if (repeat && !dueOn) {
      setError("Pick when it's next due.");
      return;
    }
    if (
      repeat?.kind !== "fixed" &&
      repeat &&
      !(Number.isInteger(repeat.every) && repeat.every >= 1)
    ) {
      setError(`Repeat at least every 1 ${repeat.unit}.`);
      return;
    }
    setError(null);
    // Shows straight away; a failure shows as a notice (see chores.changes.ts)
    onSubmit({ name: name.trim(), repeat, dueOn: dueOn || null, assigneeId });
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Label htmlFor={ids.name}>Chore</Label>
        <Input
          id={ids.name}
          ref={nameRef}
          placeholder="Take out the bins"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={60}
          autoComplete="off"
          className="h-12 rounded-xl px-4 text-base md:text-base"
        />
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold">Repeats</legend>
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
              Every
            </Label>
            <Input
              id={ids.every}
              type="number"
              inputMode="numeric"
              min={1}
              max={365}
              value={every}
              onChange={(event) => setEvery(event.target.value)}
              className="h-10 w-20 text-base tabular-nums md:text-base"
            />
            <Chips>
              <Chip active={unit === "day"} onClick={() => setUnit("day")}>
                days
              </Chip>
              <Chip active={unit === "week"} onClick={() => setUnit("week")}>
                weeks
              </Chip>
            </Chips>
          </div>
        )}
        {choice === "fixed" && (
          <div className="mt-2">
            <FixedRepeatPicker rule={fixed} around={dueOn || today()} onChange={pickFixed} />
          </div>
        )}
      </fieldset>

      {repeat?.kind === "fixed" ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold">Next due</legend>
          <FixedDayChoices
            rule={repeat}
            value={dueOn || null}
            today={today()}
            onChange={setDueOn}
          />
          <p className="text-sm text-muted-foreground">
            It stays on its days. Done early, it counts for the day it was due.
          </p>
        </fieldset>
      ) : (
        <div className="flex flex-col gap-2">
          <Label htmlFor={ids.due}>{repeat ? "Next due" : "Due"}</Label>
          <div className="flex gap-2">
            <Input
              id={ids.due}
              type="date"
              value={dueOn}
              required={repeat !== null}
              onChange={(event) => setDueOn(event.target.value)}
              className="h-12 min-w-0 flex-1 rounded-xl px-4 text-base tabular-nums md:text-base"
            />
            {!repeat && dueOn && (
              <Button type="button" variant="ghost" size="xl" onClick={() => setDueOn("")}>
                No date
              </Button>
            )}
          </div>
          {repeat && (
            <p className="text-sm text-muted-foreground">
              After it's done, it's due again {repeatAfter(repeat)} from that day.
            </p>
          )}
        </div>
      )}

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Assigned to</legend>
        <Chips>
          {members.map((member) => (
            <Chip
              key={member.id}
              active={assigneeId === member.id}
              onClick={() => setAssigneeId(member.id)}
            >
              <UserAvatar name={member.name} image={member.image} size="sm" />
              {member.id === viewerId ? "You" : firstName(member.name)}
            </Chip>
          ))}
          <Chip active={assigneeId === null} onClick={() => setAssigneeId(null)}>
            Anyone
          </Chip>
        </Chips>
      </fieldset>

      <div aria-live="polite">
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="xl" className="flex-1">
          {submitLabel}
        </Button>
        {footer}
      </div>
    </form>
  );
}

function repeatAfter({ every, unit }: { every: number; unit: RollingUnit }): string {
  if (every === 1) return `a ${unit}`;
  return `${every} ${unit}s`;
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
