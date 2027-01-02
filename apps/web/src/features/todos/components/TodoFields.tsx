import { useId, useRef, useState } from "react";

import { DueChoices } from "@/components/DueChoices.tsx";
import { CalendarBlankIcon, NoteIcon, RepeatIcon } from "@/components/icons.ts";
import { Tile, TilePanel } from "@/components/layout/Tile.tsx";
import { NotesField } from "@/components/NotesField.tsx";
import { RepeatChoices } from "@/components/RepeatChoices.tsx";
import { rowDueLabel } from "@taskhold/core/lib/dates.ts";
import type { RepeatDraft } from "@taskhold/core/lib/repeat-and-due.ts";
import { repeatLabel } from "@taskhold/core/lib/repeat-rules.ts";

import type { TodoDraft } from "@taskhold/core/features/todos/todo-draft.ts";

export function TodoFields({
  value,
  today,
  next,
  onChange,
}: {
  value: TodoDraft;
  today: string;
  next: "First due" | "Next due";
  onChange: (value: TodoDraft) => void;
}) {
  const ids = { due: useId(), notes: useId(), repeat: useId() };
  const [open, setOpen] = useState<keyof typeof ids | null>(null);
  const { when, notes } = value;
  const { repeat, dueOn } = when;
  const pick = (picked: RepeatDraft) => onChange({ notes, when: picked });
  const dueTile = useRef<HTMLButtonElement>(null);
  const closeDue = () => {
    dueTile.current?.focus();
    setOpen(null);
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
          icon={<CalendarBlankIcon aria-hidden weight="bold" className="size-4" />}
          ref={dueTile}
          label="Due"
          value={dueOn ? (rowDueLabel(dueOn, today) ?? "Today") : "No date"}
          {...tile("due")}
        />
        <Tile
          icon={<NoteIcon aria-hidden weight="bold" className="size-4" />}
          label="Notes"
          value={notes.trim() || "None"}
          {...tile("notes")}
        />
        <Tile
          icon={<RepeatIcon aria-hidden weight="bold" className="size-4" />}
          label="Repeat"
          value={repeat ? repeatLabel(repeat) : "Once"}
          wide
          {...tile("repeat")}
        />
      </div>

      {open === "due" && (
        <TilePanel id={ids.due}>
          <DueChoices when={when} today={today} onChange={pick} onChosen={closeDue} />
        </TilePanel>
      )}
      {open === "notes" && (
        <TilePanel id={ids.notes}>
          <NotesField
            placeholder="A phone number, an address, what to ask"
            value={notes}
            onChange={(typed) => onChange({ when, notes: typed })}
          />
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
