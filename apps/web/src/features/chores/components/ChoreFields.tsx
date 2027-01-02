import { useId, useRef, useState } from "react";

import { DueChoices } from "@/components/DueChoices.tsx";
import { CalendarBlankIcon, NoteIcon, RepeatIcon } from "@/components/icons.ts";
import { Tile, TilePanel } from "@/components/layout/Tile.tsx";
import { NotesField } from "@/components/NotesField.tsx";
import { RepeatChoices } from "@/components/RepeatChoices.tsx";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { rowDueLabel } from "@taskhold/core/lib/dates.ts";
import { firstNoteLine } from "@taskhold/core/lib/first-note-line.ts";
import type { RepeatDraft } from "@taskhold/core/lib/repeat-and-due.ts";
import { repeatLabel } from "@taskhold/core/lib/repeat-rules.ts";
import { youOrFirstName } from "@taskhold/core/lib/shared-with.ts";

import type { ChoreDraft } from "@taskhold/core/features/chores/chore-draft.ts";
import { AssigneeMark } from "./AssigneeMark.tsx";

export type Member = { id: string; name: string; image: string | null };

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
  next: "First due" | "Next due";
  onChange: (value: ChoreDraft) => void;
}) {
  const ids = { who: useId(), due: useId(), repeat: useId(), notes: useId() };
  const [open, setOpen] = useState<keyof typeof ids | null>(null);
  const { assigneeId, when, notes } = value;
  const { repeat, dueOn } = when;
  const assignee = members.find((member) => member.id === assigneeId) ?? null;
  const pick = (picked: RepeatDraft) => onChange({ ...value, when: picked });
  const close = () => setOpen(null);
  const dueTile = useRef<HTMLButtonElement>(null);
  const closeDue = () => {
    dueTile.current?.focus();
    close();
  };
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
          ref={dueTile}
          label="Due"
          value={dueOn ? (rowDueLabel(dueOn, today) ?? "Today") : "No date"}
          {...tile("due")}
        />
        <Tile
          icon={<RepeatIcon aria-hidden weight="bold" className="size-4" />}
          label="Repeat"
          value={repeat ? repeatLabel(repeat) : "Once"}
          wide={repeat !== null}
          {...tile("repeat")}
        />
        <Tile
          icon={<NoteIcon aria-hidden weight="bold" className="size-4" />}
          label="Notes"
          value={
            <span className="line-clamp-1 wrap-anywhere">{firstNoteLine(notes) ?? "None"}</span>
          }
          wide={repeat !== null}
          {...tile("notes")}
        />
      </div>

      {open === "who" && (
        <TilePanel id={ids.who}>
          <WhoChoices
            members={members}
            viewerId={viewerId}
            assigneeId={assigneeId}
            onPick={(id) => {
              onChange({ ...value, assigneeId: id });
              close();
            }}
          />
        </TilePanel>
      )}
      {open === "due" && (
        <TilePanel id={ids.due}>
          <DueChoices when={when} today={today} onChange={pick} onChosen={closeDue} />
        </TilePanel>
      )}
      {open === "repeat" && (
        <TilePanel id={ids.repeat}>
          <RepeatChoices when={when} today={today} next={next} onChange={pick} />
        </TilePanel>
      )}
      {open === "notes" && (
        <TilePanel id={ids.notes}>
          <NotesField
            placeholder="How it's done, or where things are"
            value={notes}
            onChange={(typed) => onChange({ ...value, notes: typed })}
          />
        </TilePanel>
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
