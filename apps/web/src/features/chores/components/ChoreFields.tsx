import { useId, useRef, useState } from "react";

import { DueChoices } from "@/components/DueChoices.tsx";
import { CalendarBlankIcon, RepeatIcon } from "@/components/icons.ts";
import { Tile, TilePanel } from "@/components/layout/AddSheet.tsx";
import { RepeatChoices } from "@/components/RepeatChoices.tsx";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { rowDueLabel } from "@/lib/dates.ts";
import type { RepeatDraft } from "@/lib/repeat-and-due.ts";
import { repeatLabel } from "@/lib/repeat-rules.ts";
import { youOrFirstName } from "@/lib/shared-with.ts";

import type { ChoreDraft } from "../chore-draft.ts";
import { AssigneeMark } from "./AssigneeMark.tsx";

export type Member = { id: string; name: string; image: string | null };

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
  const dueTile = useRef<HTMLButtonElement>(null);
  const closeDue = () => {
    // The panel goes away, so focus goes back to the tile that opened it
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
          wide
          {...tile("repeat")}
        />
      </div>

      {open === "who" && (
        <TilePanel id={ids.who}>
          <WhoChoices
            members={members}
            viewerId={viewerId}
            assigneeId={assigneeId}
            onPick={(id) => {
              onChange({ assigneeId: id, when });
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
