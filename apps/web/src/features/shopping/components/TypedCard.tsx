import type { ReactNode } from "react";

import type { Typed } from "../dock-typing.ts";
import type { Entry } from "../item-entry.ts";
import { DockCard } from "./DockCard.tsx";

/** How many of several items the card names before it counts the rest */
const NAMED = 5;

/**
 * Above the dock's field while typing: what's on the list already that matches, then how what's
 * typed will be read ("Adds Oat milk · 2 to Dairy & Eggs", "Adds 3: milk, bread, eggs · 6").
 */
export function TypedCard({
  typed,
  goesTo,
  action,
}: {
  typed: Typed;
  /** The aisle one item goes to, or on the overview the list; null when neither is worth saying */
  goesTo: string | null;
  /** On the overview: open or make the list that's named */
  action: ReactNode;
}) {
  const { entry, several, onList, moreOnList, same } = typed;
  return (
    <DockCard className="space-y-1.5">
      <div aria-live="polite" className="space-y-1.5 text-muted-foreground">
        {onList.length > 0 && (
          <p className={LINE}>
            On the list:
            {onList.map((item) => (
              <Named key={item.id} entry={item} />
            ))}
            {moreOnList > 0 && ` and ${moreOnList} more`}
          </p>
        )}
        {entry && !same && (
          <p className={LINE}>
            Adds <Named entry={entry} />
            {goesTo && (
              <>
                to <Tag>{goesTo}</Tag>
              </>
            )}
          </p>
        )}
        {several.length > 0 && (
          <p className={LINE}>
            Adds {several.length}:
            {several.slice(0, NAMED).map((each) => (
              <Named key={each.name} entry={each} />
            ))}
            {several.length > NAMED && ` and ${several.length - NAMED} more`}
          </p>
        )}
      </div>
      {action}
    </DockCard>
  );
}

const LINE = "flex flex-wrap items-center gap-x-1.5 gap-y-1";

/** "Oat milk · 2" */
function Named({ entry }: { entry: Entry }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <Tag>{entry.name}</Tag>
      {entry.quantity && (
        <>
          · <Tag>{entry.quantity}</Tag>
        </>
      )}
    </span>
  );
}

function Tag({ children }: { children: ReactNode }) {
  return (
    <b className="min-w-0 rounded-md bg-muted px-1.5 py-0.5 font-[650] text-foreground wrap-anywhere">
      {children}
    </b>
  );
}
