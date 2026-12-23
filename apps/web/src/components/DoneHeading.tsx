import { GroupHeading } from "@/components/layout/Group.tsx";

/** "Done", with Clear done at the end of the line, for chores and to-dos */
export function DoneHeading({ id, onClear }: { id: string; onClear: () => void }) {
  return (
    <GroupHeading
      id={id}
      action={
        <button
          type="button"
          onClick={onClear}
          // Its taps reach up into the gap over the heading, as the card starts right below
          className="relative -mr-2 shrink-0 rounded-lg px-2 text-sm leading-5 font-[750] text-area-fg outline-none after:absolute after:inset-x-0 after:-top-5 after:-bottom-1 focus-visible:ring-3 focus-visible:ring-ring/80 active:opacity-60"
        >
          Clear done
        </button>
      }
    >
      Done
    </GroupHeading>
  );
}
