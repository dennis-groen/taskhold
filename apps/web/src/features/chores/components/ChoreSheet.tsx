import { useQuery } from "@tanstack/react-query";
import { useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";

import {
  Sheet,
  SHEET_BODY,
  SHEET_ICON_BUTTON,
  SheetContent,
  SheetEyebrow,
} from "@/components/layout/Sheet.tsx";
import { BroomIcon, CheckIcon, PencilSimpleIcon, SuitcaseRollingIcon } from "@/components/icons.ts";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { Button } from "@/components/ui/button";
import { DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Spinner } from "@/components/ui/spinner";
import { formFocusTarget, openedByOf } from "@/lib/form-focus.ts";
import type { PersonSummary } from "@/lib/shared-with.ts";
import { cn } from "cn";

import { choreSheet, type ChoreSheetView } from "../chore-sheet.ts";
import type { Chore } from "../chores.api.ts";
import { useChoreActions, useManageChores } from "../chores.hooks.ts";
import { choreQuery } from "../chores.queries.ts";
import { AssigneeMark } from "./AssigneeMark.tsx";
import type { Member } from "./ChoreFields.tsx";
import { ChoreForm } from "./ChoreForm.tsx";

/**
 * A chore, read first: when it's due, how it repeats, whose it is and when it was last done, with
 * Mark done under the thumb, Skip and Put off beside each other, and the history below. The
 * pencil turns the sheet into the form to change it.
 */
export function ChoreSheet({
  chore,
  members,
  viewer,
  today,
  onComplete,
  onUndo,
  onClose,
}: {
  /** The chore to show; null keeps the sheet closed */
  chore: Chore | null;
  members: Member[];
  viewer: PersonSummary;
  today: string;
  onComplete: (chore: Chore) => void;
  onUndo: (choreId: string) => void;
  onClose: () => void;
}) {
  return (
    <Sheet open={chore !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent>
        {chore && (
          <SheetBody
            // Fresh state for each chore
            key={chore.id}
            chore={chore}
            members={members}
            viewer={viewer}
            today={today}
            onComplete={onComplete}
            onUndo={onUndo}
            onClose={onClose}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function SheetBody({
  chore,
  members,
  viewer,
  today,
  onComplete,
  onUndo,
  onClose,
}: {
  chore: Chore;
  members: Member[];
  viewer: PersonSummary;
  today: string;
  onComplete: (chore: Chore) => void;
  onUndo: (choreId: string) => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const { save, remove } = useManageChores(members);

  return (
    <>
      <SheetEyebrow
        icon={BroomIcon}
        actions={
          !editing && (
            <button
              type="button"
              aria-label={`Change ${chore.name}`}
              onClick={(event) => {
                // The pencil goes away, so focus moves into the form that takes its place
                const openedBy = openedByOf(event);
                flushSync(() => setEditing(true));
                formFocusTarget(formRef.current, { forTyping: false, openedBy })?.focus();
              }}
              className={SHEET_ICON_BUTTON}
            >
              <PencilSimpleIcon weight="bold" className="size-5" />
            </button>
          )
        }
      >
        {editing ? "Change chore" : "Chore · shared"}
      </SheetEyebrow>

      {editing ? (
        <div className={cn("overflow-y-auto", SHEET_BODY)}>
          <DrawerTitle className="sr-only">Change {chore.name}</DrawerTitle>
          <DrawerDescription className="sr-only">
            Everyone in the household sees the change.
          </DrawerDescription>
          <ChoreForm
            chore={chore}
            members={members}
            viewerId={viewer.id}
            formRef={formRef}
            onSubmit={(input) => {
              save(chore, input);
              setEditing(false);
            }}
            footer={
              <Button
                type="button"
                variant="destructive-ghost"
                size="xl"
                className="mt-2 rounded-2xl"
                onClick={() => {
                  // Gone from the list straight away, with a moment to undo before it's deleted
                  remove(chore);
                  onClose();
                }}
              >
                Delete chore
              </Button>
            }
          />
        </div>
      ) : (
        <ReadView
          chore={chore}
          viewer={viewer}
          today={today}
          onComplete={() => onComplete(chore)}
          onUndo={() => onUndo(chore.id)}
          onClose={onClose}
        />
      )}
    </>
  );
}

function ReadView({
  chore,
  viewer,
  today,
  onComplete,
  onUndo,
  onClose,
}: {
  chore: Chore;
  viewer: PersonSummary;
  today: string;
  onComplete: () => void;
  onUndo: () => void;
  onClose: () => void;
}) {
  const { data: detail, isPending } = useQuery(choreQuery(chore.id));
  const view = choreSheet(chore, {
    history: detail?.history,
    viewerId: viewer.id,
    today,
    now: Temporal.Now.instant(),
    timeZone: Temporal.Now.timeZoneId(),
  });
  return (
    <div className={cn("overflow-y-auto", SHEET_BODY, "pt-1")}>
      <DrawerTitle className="text-[2rem] leading-[1.05] break-words">{chore.name}</DrawerTitle>
      <DrawerDescription className="sr-only">
        When it's due, who it's for, and who did it lately.
      </DrawerDescription>
      <ChoreFacts chore={chore} facts={view.facts} />
      {view.held && (
        <p className="mt-2 flex items-start gap-2.5 rounded-xl bg-area-tint px-3.5 py-3 text-[0.9375rem] text-pretty">
          <SuitcaseRollingIcon
            aria-hidden
            weight="duotone"
            className="mt-0.5 size-5 shrink-0 text-area-fg"
          />
          <span>{view.held}</span>
        </p>
      )}
      <ChoreActionButtons
        chore={chore}
        view={view}
        viewer={viewer}
        today={today}
        onComplete={onComplete}
        onClose={onClose}
      />
      <ChoreHistory history={view.history} isPending={isPending} onUndo={onUndo} />
    </div>
  );
}

/** Due, repeat, who it's for and when it was last done, in four tiles */
function ChoreFacts({ chore, facts }: { chore: Chore; facts: ChoreSheetView["facts"] }) {
  return (
    <dl className="mt-5 grid grid-cols-2 gap-2">
      <Fact label="Due">
        <span className={cn(facts.due.late && "text-destructive")}>{facts.due.text}</span>
      </Fact>
      <Fact label="Repeat">{facts.repeat}</Fact>
      <Fact label="Assigned to">
        {chore.assignee ? (
          <span className="flex items-center gap-2">
            <UserAvatar
              name={chore.assignee.name}
              image={chore.assignee.image}
              size="sm"
              className="data-[size=sm]:size-6"
            />
            <span className="truncate">{facts.assignee}</span>
          </span>
        ) : (
          facts.assignee
        )}
      </Fact>
      <Fact label="Last done">{facts.lastDone}</Fact>
    </dl>
  );
}

/** Mark done (or that it's done today), then Skip this time and Put off when they apply */
function ChoreActionButtons({
  chore,
  view,
  viewer,
  today,
  onComplete,
  onClose,
}: {
  chore: Chore;
  view: ChoreSheetView;
  viewer: PersonSummary;
  today: string;
  onComplete: () => void;
  onClose: () => void;
}) {
  const actions = useChoreActions(viewer);
  const { primary, others } = view;
  return (
    <div className="mt-5">
      {primary.kind === "markDone" ? (
        <Button
          size="xl"
          className="h-auto min-h-16 w-full flex-col gap-0 rounded-2xl py-2.5"
          onClick={() => {
            onComplete();
            onClose();
          }}
        >
          <span className="flex items-center gap-2 text-[1.0625rem] font-[750]">
            <CheckIcon weight="bold" aria-hidden className="size-5" />
            Mark done
          </span>
          {primary.sub && (
            <span className="text-[0.8125rem] font-medium opacity-80">{primary.sub}</span>
          )}
        </Button>
      ) : (
        <div className="flex min-h-16 flex-col items-center justify-center rounded-2xl bg-area-tint px-4 py-2.5 text-center">
          <span className="flex items-center gap-2 font-[750] text-area-fg">
            <CheckIcon weight="bold" aria-hidden className="size-5" />
            {primary.title}
          </span>
          {primary.detail && (
            <span className="text-[0.8125rem] text-muted-foreground">{primary.detail}</span>
          )}
        </div>
      )}

      {others.length > 0 && (
        <>
          <div className={cn("mt-2 grid gap-2", others.length > 1 && "grid-cols-2")}>
            {others.map((other) => (
              <TwoLineButton
                key={other.action}
                title={other.title}
                sub={other.sub}
                onClick={() => {
                  actions[other.action](chore, today);
                  onClose();
                }}
              />
            ))}
          </div>
          <p className="mt-2 px-1 text-[0.8125rem] text-muted-foreground">{view.explainer}</p>
        </>
      )}
    </div>
  );
}

/** Who did it or skipped it lately, newest first; the newest can be undone for a short while */
function ChoreHistory({
  history,
  isPending,
  onUndo,
}: {
  history: ChoreSheetView["history"];
  isPending: boolean;
  onUndo: () => void;
}) {
  const lines = history ?? [];
  return (
    <section className="mt-7" aria-labelledby="chore-history">
      <div className="flex items-baseline justify-between">
        <h3 id="chore-history" className="text-sm font-[750]">
          History
        </h3>
        {lines.length > 1 && (
          <span className="text-[0.8125rem] text-muted-foreground">Newest first</span>
        )}
      </div>
      {isPending ? (
        <div className="flex justify-center py-6">
          <Spinner />
        </div>
      ) : lines.length === 0 ? (
        <p className="py-3 text-sm text-muted-foreground">Not done yet.</p>
      ) : (
        <ul className="mt-1">
          {lines.map((line) => (
            <li
              key={line.id}
              className="flex min-h-14 items-center gap-3 border-b border-border py-2 last:border-b-0"
            >
              <AssigneeMark person={line.person && { name: line.person.name, image: null }} />
              <span className="min-w-0 flex-1 text-sm">
                <span className="block font-[650]">{line.line}</span>
                <span className="block text-[0.8125rem] text-muted-foreground">{line.when}</span>
              </span>
              {line.undoable && (
                <Button
                  variant="secondary"
                  size="sm"
                  // A little more than sm's 44px: the row can sit on a fraction of a pixel, which
                  // costs the hit area its edge (pnpm screenshots --tap-targets)
                  className="after:-inset-y-2"
                  onClick={onUndo}
                >
                  Undo
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl bg-muted px-3.5 py-2.5">
      <dt className="text-xs font-[650] text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 truncate text-[1.0625rem] font-[750]">{children}</dd>
    </div>
  );
}

function TwoLineButton({
  title,
  sub,
  onClick,
}: {
  title: string;
  sub: string;
  onClick: () => void;
}) {
  return (
    <Button
      variant="secondary"
      onClick={onClick}
      className="h-auto min-h-14 flex-col gap-0 rounded-2xl py-2"
    >
      <span className="text-[0.9375rem] font-[700]">{title}</span>
      <span className="text-xs font-medium text-muted-foreground">{sub}</span>
    </Button>
  );
}
