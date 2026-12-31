import type { ReactNode } from "react";

import type { Typed } from "@taskhold/core/features/shopping/dock-typing.ts";
import type { Entry } from "@taskhold/core/features/shopping/item-entry.ts";
import { DockCard } from "./DockCard.tsx";

const NAMED = 5;

export function TypedCard({
  typed,
  goesTo,
  action,
}: {
  typed: Typed;
  goesTo: string | null;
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
