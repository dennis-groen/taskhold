import { useId } from "react";

import { PencilSimpleIcon, QrCodeIcon } from "@/components/icons.ts";
import { SHEET_ICON_BUTTON } from "@/components/layout/Sheet.tsx";

import { canRing } from "../entry-draft.ts";
import { isKnownKind } from "../entry-groups.ts";
import { KIND_ICONS, OTHER_KIND_ICON } from "../entry-kinds.ts";
import type { Entry } from "../house-info.api.ts";
import { CopyLine } from "./CopyLine.tsx";

/**
 * One entry on the House info page: its title, then its lines to copy. A kind from a newer version
 * of the app shows the same way, without the pencil.
 */
export function EntryCard({
  entry,
  changed,
  onEdit,
  onShowQr,
}: {
  entry: Entry;
  /** "Changed by Sam yesterday" */
  changed: string;
  onEdit: () => void;
  onShowQr: () => void;
}) {
  const titleId = useId();
  const known = isKnownKind(entry.kind);
  const KindIcon = isKnownKind(entry.kind) ? KIND_ICONS[entry.kind] : OTHER_KIND_ICON;
  // Only a number with digits gets a call button (an older app may have saved one without)
  const phone = entry.kind === "contact" && canRing(entry.fields.phone) ? entry.fields.phone : "";

  return (
    <article aria-labelledby={titleId} className="py-2.5 pr-2 pl-4">
      <div className="flex items-center gap-3.5">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center">
          <KindIcon className="size-[22px] text-area-fg" weight="duotone" />
        </span>
        <h3 id={titleId} className="min-w-0 flex-1 text-base font-[650] break-words">
          {entry.title}
        </h3>
        <div className="flex shrink-0 items-center">
          {entry.kind === "wifi" && (
            <button
              type="button"
              aria-label={`Show a QR code for ${entry.title}`}
              onClick={onShowQr}
              className={SHEET_ICON_BUTTON}
            >
              <QrCodeIcon weight="bold" className="size-5" />
            </button>
          )}
          {known && (
            <button
              type="button"
              aria-label={`Change ${entry.title}`}
              onClick={onEdit}
              className={SHEET_ICON_BUTTON}
            >
              <PencilSimpleIcon weight="bold" className="size-5" />
            </button>
          )}
        </div>
      </div>
      <div className="pl-[3.375rem]">
        {entry.lines.map((line, index) => (
          <CopyLine
            // Lines don't change order within an entry, and a newer kind may repeat a label
            // oxlint-disable-next-line react/no-array-index-key -- see above
            key={index}
            line={line}
            call={phone && line.value === phone ? phone : undefined}
          />
        ))}
        <p className="pt-0.5 pr-2 pb-1 text-[0.8125rem] text-muted-foreground">
          {known ? changed : "Update taskhold to edit this."}
        </p>
      </div>
    </article>
  );
}
