import { useId, useRef, useState } from "react";

import { DueChoices } from "@/components/DueChoices.tsx";
import { CalendarBlankIcon, NoteIcon, RepeatIcon } from "@/components/icons.ts";
import { Tile, TilePanel } from "@/components/layout/AddSheet.tsx";
import { RepeatChoices } from "@/components/RepeatChoices.tsx";
import { Textarea } from "@/components/ui/textarea";
import { rowDueLabel } from "@/lib/dates.ts";
import type { RepeatDraft } from "@/lib/repeat-and-due.ts";
import { repeatLabel } from "@/lib/repeat-rules.ts";

/** Everything about a to-do but its name, while it's being added or changed */
export type TodoDraft = { when: RepeatDraft; notes: string };

/**
 * Due, Notes and Repeat as tiles that each open their choices underneath: the same for adding a
 * to-do and changing one, and the same shape as a chore's.
 */
export function TodoFields({
  value,
  today,
  next,
  onChange,
}: {
  value: TodoDraft;
  today: string;
  /** What the due date is called: "First due" for a new to-do, "Next due" for one there already */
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
    // The panel goes away, so focus goes back to the tile that opened it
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
          <Textarea
            aria-label="Notes"
            placeholder="A phone number, an address, what to ask"
            value={notes}
            onChange={(event) => onChange({ when, notes: event.target.value })}
            maxLength={1000}
            rows={3}
            className="rounded-xl px-4 py-3 text-base md:text-base"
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
