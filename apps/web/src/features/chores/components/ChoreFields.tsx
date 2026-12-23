import { useId, useState, type ReactNode } from "react";

import { DuePicker } from "@/components/DuePicker.tsx";
import { CalendarBlankIcon, RepeatIcon } from "@/components/icons.ts";
import { Choices, Tile } from "@/components/layout/AddSheet.tsx";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { rowDueLabel, shortDate } from "@/lib/dates.ts";
import { youOrFirstName } from "@/lib/shared-with.ts";

import { repeatLabel } from "../chore-dates.ts";
import type { ChoreInput, FixedRepeatInput, RepeatInput } from "../chores.api.ts";
import {
  draftOf,
  MAX_EVERY,
  pickDue,
  pickFixedUnit,
  pickKind,
  pickRepeat,
  repeatKind,
  type RepeatDraft,
} from "../repeat-and-due.ts";
import { AssigneeMark } from "./AssigneeMark.tsx";
import { EveryStepper } from "./EveryStepper.tsx";
import { FixedDayChoices } from "./FixedDayChoices.tsx";
import { FixedRepeatPicker } from "./FixedRepeatPicker.tsx";

export type Member = { id: string; name: string; image: string | null };

/** Everything about a chore but its name, while it's being added or changed */
export type ChoreDraft = { assigneeId: string | null; when: RepeatDraft };

export function choreDraftOf({
  assigneeId,
  repeat,
  dueOn,
}: Pick<ChoreInput, "assigneeId" | "repeat" | "dueOn">): ChoreDraft {
  return { assigneeId, when: draftOf({ repeat, dueOn }) };
}

/**
 * Who, Due and Repeat as tiles that each open their choices underneath: the same for adding a chore
 * and changing one. Repeat has a row of its own, as "Every other Mon and Thu" needs the room.
 */
export function ChoreFields({
  value,
  members,
  viewerId,
  today,
  next,
  onChange,
}: {
  value: ChoreDraft;
  members: Member[];
  viewerId: string;
  today: string;
  /** What the due date is called: "First due" for a new chore, "Next due" for one there already */
  next: "First due" | "Next due";
  onChange: (value: ChoreDraft) => void;
}) {
  const ids = { who: useId(), due: useId(), repeat: useId() };
  const [open, setOpen] = useState<keyof typeof ids | null>(null);
  const { assigneeId, when } = value;
  const { repeat, dueOn } = when;
  const assignee = members.find((member) => member.id === assigneeId) ?? null;
  const pick = (picked: RepeatDraft) => onChange({ assigneeId, when: picked });
  const close = () => setOpen(null);
  const tile = (name: keyof typeof ids) => ({
    open: open === name,
    controls: ids[name],
    onClick: () => setOpen(open === name ? null : name),
  });

  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        <Tile
          icon={<AssigneeMark person={assignee} size="tile" />}
          label="Who"
          value={assignee ? youOrFirstName(assignee, viewerId) : "Anyone"}
          {...tile("who")}
        />
        <Tile
          icon={<CalendarBlankIcon aria-hidden weight="bold" className="size-4" />}
          label="Due"
          value={dueOn ? (rowDueLabel(dueOn, today) ?? "Today") : "No date"}
          {...tile("due")}
        />
        <Tile
          icon={<RepeatIcon aria-hidden weight="bold" className="size-4" />}
          label="Repeat"
          value={repeat ? repeatLabel(repeat) : "Once"}
          wide
          {...tile("repeat")}
        />
      </div>

      {open === "who" && (
        <Panel id={ids.who}>
          <WhoChoices
            members={members}
            viewerId={viewerId}
            assigneeId={assigneeId}
            onPick={(id) => {
              onChange({ assigneeId: id, when });
              close();
            }}
          />
        </Panel>
      )}
      {open === "due" && (
        <Panel id={ids.due}>
          {repeat?.kind === "fixed" ? (
            <FixedDayChoices
              rule={repeat}
              value={dueOn}
              today={today}
              onChange={(day) => {
                pick(pickDue(when, day, today));
                close();
              }}
            />
          ) : (
            <DuePicker
              value={dueOn}
              today={today}
              optional={repeat === null}
              onChange={(day) => pick(pickDue(when, day, today))}
              onChosen={close}
            />
          )}
        </Panel>
      )}
      {open === "repeat" && (
        <Panel id={ids.repeat}>
          <RepeatChoices when={when} today={today} next={next} onChange={pick} />
        </Panel>
      )}
    </div>
  );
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
          className="max-w-full has-data-[slot=avatar]:pl-1.5"
        >
          {member && <UserAvatar name={member.name} image={member.image} size="sm" />}
          <span className="truncate">{member ? youOrFirstName(member, viewerId) : "Anyone"}</span>
        </Button>
      ))}
    </div>
  );
}

/** Once, every so many days or weeks, or on set days, with what that means for the due date */
function RepeatChoices({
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
        />
      )}
      {repeat && repeat.kind !== "fixed" && <RollingRepeat repeat={repeat} onChange={choose} />}
      {repeat && (
        <p className="text-sm text-pretty text-muted-foreground">
          {repeat.kind === "fixed"
            ? "It stays on its days. Done early, it counts for the day it was due."
            : `${repeatLabel(repeat)}, counted from the day it's marked done.`}{" "}
          {due}
        </p>
      )}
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
        label={`Every how many ${unit}s`}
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
