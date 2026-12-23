import { useId, type ReactNode } from "react";

import { PencilSimpleIcon, PhoneIcon, QrCodeIcon } from "@/components/icons.ts";
import { SHEET_ICON_BUTTON } from "@/components/layout/Sheet.tsx";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "cn";

import { entryCardContent } from "../entry-card.ts";
import { isKnownKind } from "../entry-groups.ts";
import type { Entry } from "../house-info.api.ts";
import { CopyLine } from "./CopyLine.tsx";

/**
 * One entry on the House info page: its title and what someone came for (entry-card.ts), each one
 * tap to copy. A kind from a newer version of the app shows as the API's plain lines instead,
 * without the pencil.
 */
export function EntryCard({
  entry,
  onEdit,
  onShowQr,
}: {
  entry: Entry;
  onEdit: () => void;
  onShowQr: () => void;
}) {
  const titleId = useId();
  if (!isKnownKind(entry.kind)) return <PlainCard entry={entry} titleId={titleId} />;

  const { aside, titleLine, answer, answerName, phone, without } = entryCardContent(entry);
  const title = <Title id={titleId}>{entry.title}</Title>;
  const pencil = (
    <button
      type="button"
      aria-label={`Change ${entry.title}`}
      onClick={onEdit}
      className={SHEET_ICON_BUTTON}
    >
      <PencilSimpleIcon weight="bold" className="size-5" />
    </button>
  );
  const answerLine = answer && (
    <CopyLine line={answer} name={answerName} heading={titleLine ? undefined : title} aside={aside}>
      {phone && (
        <a
          href={`tel:${phone.replaceAll(/[^0-9+*#]/g, "")}`}
          className={cn(buttonVariants({ variant: "soft", size: "lg" }), "gap-1.5 px-3")}
        >
          <PhoneIcon weight="bold" aria-hidden />
          Call<span className="sr-only"> {entry.title}</span>
        </a>
      )}
      {!titleLine && pencil}
    </CopyLine>
  );

  return (
    <article aria-labelledby={titleId} className="py-1.5 pr-1.5 pl-4">
      {titleLine && (
        <CopyLine line={titleLine} heading={title} headingIsValue>
          <Button
            variant="soft"
            size="lg"
            aria-label={`Show a QR code for ${entry.title}`}
            className="gap-1.5 px-3"
            onClick={onShowQr}
          >
            <QrCodeIcon aria-hidden weight="bold" />
            QR code
          </Button>
          {pencil}
        </CopyLine>
      )}
      {/* Under a title of its own, the answer's Show ends where the QR code's button does */}
      {answerLine && <div className={cn(titleLine && "pr-12")}>{answerLine}</div>}
      {!answerLine && !titleLine && (
        <div className="flex min-h-11 items-center gap-1">
          <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
            {title}
            {aside && <span className="text-sm text-muted-foreground">{aside}</span>}
          </div>
          {pencil}
        </div>
      )}
      {without && <p className="pb-1.5 text-sm text-muted-foreground">{without}</p>}
    </article>
  );
}

/** A kind this app doesn't know: every line the API sends, as it names them */
function PlainCard({ entry, titleId }: { entry: Entry; titleId: string }) {
  return (
    <article aria-labelledby={titleId} className="py-2.5 pr-1.5 pl-4">
      <Title id={titleId}>{entry.title}</Title>
      {entry.lines.map((line, index) => (
        // Lines don't change order within an entry, and a newer kind may repeat a label
        <CopyLine key={index} line={line} name={`${entry.title} ${line.label}`} />
      ))}
      <p className="pt-0.5 pb-1 text-[0.8125rem] text-muted-foreground">
        Update taskhold to edit this.
      </p>
    </article>
  );
}

function Title({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h3 id={id} className="min-w-0 text-base leading-6 font-[650] break-words">
      {children}
    </h3>
  );
}
