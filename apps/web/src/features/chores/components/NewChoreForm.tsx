import { useId, useState, type FormEvent, type ReactNode, type RefObject } from "react";

import { CalendarBlankIcon, MinusIcon, PlusIcon, RepeatIcon } from "@/components/icons.ts";
import { BigTitleInput, Choices, Tile } from "@/components/layout/AddSheet.tsx";
import { FieldError } from "@/components/FieldError.tsx";
import { SHEET_BODY } from "@/components/layout/Sheet.tsx";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { Button } from "@/components/ui/button";
import { rowDueLabel, shortDate, today as todayOnDevice } from "@/lib/dates.ts";
import { firstName, namesList, youOrFirstName } from "@/lib/shared-with.ts";
import { useFieldErrors } from "@/lib/use-field-errors.ts";
import { cn } from "cn";

import { repeatLabel } from "../chore-dates.ts";
import type { ChoreInput, FixedRepeatInput, RepeatInput } from "../chores.api.ts";
import { useManageChores } from "../chores.hooks.ts";
import { chooseRepeat, fixedRuleFor, problemWith, type RepeatAndDue } from "../repeat-and-due.ts";
import { AssigneeMark } from "./AssigneeMark.tsx";
import type { Member } from "./ChoreForm.tsx";
import { FixedDayChoices } from "./FixedDayChoices.tsx";
import { FixedRepeatPicker } from "./FixedRepeatPicker.tsx";

type Open = "who" | "due" | "repeat" | null;

// How far a repeat goes: up to a year, in days or weeks
const MAX_EVERY = { day: 365, week: 52 };

/**
 * Adding a chore, made for the keyboard being up: the name typed big, then Who, Due and Repeat as
 * three tiles. Due starts on Today, which is how people use the + button. Each tile opens its
 * choices under the row, and the line by the button says who else will see it.
 */
export function NewChoreForm({
  members,
  viewerId,
  name,
  onNameChange,
  nameRef,
  onAdded,
}: {
  members: Member[];
  viewerId: string;
  /** Kept by the sheet, so switching to To-do keeps what's typed */
  name: string;
  onNameChange: (name: string) => void;
  nameRef: RefObject<HTMLInputElement | null>;
  onAdded: () => void;
}) {
  const ids = { who: useId(), due: useId(), repeat: useId() };
  const errors = useFieldErrors<"name" | "due">();
  const { add } = useManageChores(members);
  const today = todayOnDevice();
  const [assigneeId, setAssigneeId] = useState<string | null>(null);
  const [repeatAndDue, setRepeatAndDue] = useState<RepeatAndDue>({ repeat: null, dueOn: today });
  const { repeat, dueOn } = repeatAndDue;
  const [open, setOpen] = useState<Open>(null);

  const assignee = members.find((member) => member.id === assigneeId) ?? null;

  function toggle(tile: Exclude<Open, null>) {
    setOpen((current) => (current === tile ? null : tile));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      errors.show({ field: "name", message: "Give the chore a name." }, nameRef.current);
      return;
    }
    // A repeating chore always has a next due date. The tiles always give it one; this is a guard
    if (problemWith(repeatAndDue) === "due") {
      setOpen("due");
      const dueTile = event.currentTarget.querySelector(`[aria-controls="${ids.due}"]`);
      errors.show({ field: "due", message: "Pick when it's next due." }, dueTile);
      return;
    }
    const input: ChoreInput = { name: name.trim(), repeat, dueOn, assigneeId };
    // Shows in the list straight away; a failure shows as a notice
    add(input);
    onAdded();
  }

  return (
    <form noValidate onSubmit={submit} className={cn(SHEET_BODY, "pt-3")}>
      <BigTitleInput
        ref={nameRef}
        aria-label="Chore"
        placeholder="Take out the bins"
        value={name}
        onChange={(event) => {
          onNameChange(event.target.value);
          errors.clear();
        }}
        maxLength={60}
        {...errors.describe("name")}
      />
      <FieldError error={errors.messageFor("name")} className="mt-1" />

      <div className="mt-4 flex gap-2">
        <Tile
          icon={<AssigneeMark person={assignee} size="tile" />}
          label="Who"
          value={personLabel(assignee, viewerId)}
          open={open === "who"}
          onClick={() => toggle("who")}
          controls={ids.who}
        />
        <Tile
          icon={<CalendarBlankIcon aria-hidden weight="bold" className="size-4" />}
          label="Due"
          value={dueOn ? (rowDueLabel(dueOn, today) ?? "Today") : "No date"}
          open={open === "due"}
          onClick={() => toggle("due")}
          controls={ids.due}
        />
        <Tile
          icon={<RepeatIcon aria-hidden weight="bold" className="size-4" />}
          label="Repeat"
          value={repeat ? repeatLabel(repeat) : "Once"}
          open={open === "repeat"}
          onClick={() => toggle("repeat")}
          controls={ids.repeat}
        />
      </div>
      <FieldError error={errors.messageFor("due")} className="mt-2" />

      {open === "who" && (
        <Panel id={ids.who}>
          <WhoChoices
            members={members}
            viewerId={viewerId}
            assigneeId={assigneeId}
            onPick={(id) => {
              setAssigneeId(id);
              setOpen(null);
            }}
          />
        </Panel>
      )}

      {open === "due" && (
        <Panel id={ids.due}>
          <DueChoices
            value={repeatAndDue}
            today={today}
            onChange={(next) => {
              setRepeatAndDue(next);
              errors.clear();
            }}
            onPicked={() => setOpen(null)}
          />
        </Panel>
      )}

      {open === "repeat" && (
        <Panel id={ids.repeat}>
          <RepeatChoices value={repeatAndDue} today={today} onChange={setRepeatAndDue} />
        </Panel>
      )}

      <div className="mt-5 flex items-center gap-3">
        <WhoSeesIt others={members.filter((member) => member.id !== viewerId)} />
        <Button type="submit" size="xl" className="shrink-0 rounded-2xl px-6">
          Add chore
        </Button>
      </div>
    </form>
  );
}

/** "You", their first name, or "Anyone" for nobody */
function personLabel(member: Member | null, viewerId: string): string {
  return member ? youOrFirstName(member, viewerId) : "Anyone";
}

function WhoChoices({
  members,
  viewerId,
  assigneeId,
  onPick,
}: {
  members: Member[];
  viewerId: string;
  assigneeId: string | null;
  onPick: (assigneeId: string | null) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {[null, ...members].map((member) => (
        <Button
          key={member?.id ?? "anyone"}
          type="button"
          variant="chip"
          aria-pressed={assigneeId === (member?.id ?? null)}
          onClick={() => onPick(member?.id ?? null)}
          className="has-data-[slot=avatar]:pl-1.5"
        >
          {member && <UserAvatar name={member.name} image={member.image} size="sm" />}
          {personLabel(member, viewerId)}
        </Button>
      ))}
    </div>
  );
}

/**
 * When it's due: one of its days for a chore on set days; otherwise today, tomorrow, no date (for
 * a one-off), or a date. Picking a choice closes the panel; typing a date doesn't.
 */
function DueChoices({
  value,
  today,
  onChange,
  onPicked,
}: {
  value: RepeatAndDue;
  today: string;
  onChange: (value: RepeatAndDue) => void;
  onPicked: () => void;
}) {
  const { repeat, dueOn } = value;
  const pick = (next: string | null) => onChange({ repeat, dueOn: next });
  if (repeat?.kind === "fixed") {
    return (
      <FixedDayChoices
        rule={repeat}
        value={dueOn}
        today={today}
        onChange={(day) => {
          pick(day);
          onPicked();
        }}
      />
    );
  }
  const tomorrow = Temporal.PlainDate.from(today).add({ days: 1 }).toString();
  return (
    <>
      <Choices
        label="Due"
        value={dueOn === today ? "today" : dueOn === tomorrow ? "tomorrow" : dueOn ? "on" : "none"}
        options={[
          { value: "today", label: "Today" },
          { value: "tomorrow", label: "Tomorrow" },
          ...(repeat ? [] : [{ value: "none" as const, label: "No date" }]),
        ]}
        onChange={(choice) => {
          pick(choice === "today" ? today : choice === "tomorrow" ? tomorrow : null);
          onPicked();
        }}
      />
      <label className="mt-3 flex items-center gap-3 text-sm font-[650] text-muted-foreground">
        Or on
        <input
          type="date"
          min={today}
          value={dueOn ?? ""}
          onChange={(event) => pick(event.target.value || (repeat ? today : null))}
          className="h-11 flex-1 rounded-xl bg-muted px-3 text-base text-foreground tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/80"
        />
      </label>
    </>
  );
}

/** Once, every so many days or weeks, or on set days, with what that means for the first due date */
function RepeatChoices({
  value,
  today,
  onChange,
}: {
  value: RepeatAndDue;
  today: string;
  onChange: (value: RepeatAndDue) => void;
}) {
  const { repeat, dueOn } = value;
  // The due date follows the rule picked (repeat-and-due.ts)
  const choose = (next: RepeatInput | null) => onChange(chooseRepeat(value, next, today));
  const firstDue = `First due ${dueOn === today ? "today, " : ""}${shortDate(dueOn ?? today)}.`;
  return (
    <>
      <Choices
        label="Repeat"
        value={repeat ? (repeat.kind === "fixed" ? "fixed" : "every") : "once"}
        options={[
          { value: "once", label: "Once" },
          { value: "every", label: "Every…" },
          { value: "fixed", label: "On set days" },
        ]}
        onChange={(choice) => {
          if (choice === "fixed") choose(fixedRuleFor(value, today));
          else if (choice === "once") choose(null);
          else choose({ kind: "rolling", every: 1, unit: "week" });
        }}
      />
      {repeat?.kind === "fixed" && (
        <div className="mt-3">
          <FixedRepeatPicker rule={repeat} around={dueOn ?? today} onChange={choose} />
          <p className="mt-3 text-sm text-muted-foreground">
            {repeatLabel(repeat)}, whenever it's done. {firstDue}
          </p>
        </div>
      )}
      {repeat && repeat.kind !== "fixed" && (
        <>
          <EveryStepper repeat={repeat} onChange={choose} />
          <p className="mt-3 text-sm text-muted-foreground">
            {repeatLabel(repeat)}, counted from the day it's marked done. {firstDue}
          </p>
        </>
      )}
    </>
  );
}

/** "Every [−] 2 [+] days | weeks", up to a year */
function EveryStepper({
  repeat,
  onChange,
}: {
  repeat: Exclude<RepeatInput, FixedRepeatInput>;
  onChange: (repeat: RepeatInput) => void;
}) {
  return (
    <div className="mt-3 flex items-center gap-2.5">
      <span className="flex h-[50px] items-center rounded-[14px] bg-muted">
        <button
          type="button"
          aria-label="Fewer"
          disabled={repeat.every <= 1}
          onClick={() => onChange({ ...repeat, every: repeat.every - 1 })}
          className="grid size-11 place-items-center rounded-[12px] outline-none focus-visible:ring-3 focus-visible:ring-ring/80 active:scale-[0.92] disabled:opacity-40"
        >
          <MinusIcon weight="bold" className="size-5" />
        </button>
        <b
          aria-live="polite"
          className="min-w-8 text-center text-xl font-[800] tabular-nums [font-stretch:125%]"
        >
          {repeat.every}
        </b>
        <button
          type="button"
          aria-label="More"
          disabled={repeat.every >= MAX_EVERY[repeat.unit]}
          onClick={() => onChange({ ...repeat, every: repeat.every + 1 })}
          className="grid size-11 place-items-center rounded-[12px] outline-none focus-visible:ring-3 focus-visible:ring-ring/80 active:scale-[0.92] disabled:opacity-40"
        >
          <PlusIcon weight="bold" className="size-5" />
        </button>
      </span>
      <Choices
        label="Unit"
        value={repeat.unit}
        options={[
          { value: "day", label: repeat.every === 1 ? "day" : "days" },
          { value: "week", label: repeat.every === 1 ? "week" : "weeks" },
        ]}
        onChange={(unit) =>
          onChange({ kind: "rolling", unit, every: Math.min(repeat.every, MAX_EVERY[unit]) })
        }
        className="flex-1"
      />
    </div>
  );
}

/** Who else will see the chore, by face and name */
function WhoSeesIt({ others }: { others: Member[] }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2 text-sm font-[600] text-muted-foreground">
      {others.length > 0 && (
        <span aria-hidden className="flex shrink-0">
          {others.slice(0, 3).map((member, index) => (
            <UserAvatar
              key={member.id}
              name={member.name}
              image={member.image}
              size="sm"
              className={cn("ring-2 ring-sheet", index > 0 && "-ml-1.5")}
            />
          ))}
        </span>
      )}
      <span className="min-w-0">
        {others.length > 0
          ? `${namesList(others.map((member) => firstName(member.name)))} will see it`
          : "Everyone who joins will see it"}
      </span>
    </span>
  );
}

function Panel({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div
      id={id}
      className="mt-3 border-t border-border pt-4 transition-[opacity,translate] duration-200 ease-(--ease-out) starting:-translate-y-1 starting:opacity-0 motion-reduce:transition-none"
    >
      {children}
    </div>
  );
}
