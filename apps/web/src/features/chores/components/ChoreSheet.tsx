import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";

import {
  Sheet,
  SHEET_BODY,
  SHEET_ICON_BUTTON,
  SheetContent,
  SheetEyebrow,
} from "@/components/layout/Sheet.tsx";
import { NotesText } from "@/components/layout/NotesText.tsx";
import { Fact } from "@/components/layout/Fact.tsx";
import { MainAction, MainActionDone, UndoButton } from "@/components/layout/MainAction.tsx";
import { OtherActions } from "@/components/layout/OtherActions.tsx";
import { BroomIcon, PencilSimpleIcon, SuitcaseRollingIcon } from "@/components/icons.ts";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { Button } from "@/components/ui/button";
import { DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Spinner } from "@/components/ui/spinner";
import { formFocusTarget, openedByOf } from "@/lib/form-focus.ts";
import type { PersonSummary } from "@taskhold/core/lib/shared-with.ts";
import { cn } from "cn";

import { choreSheet, type ChoreSheetView } from "@taskhold/core/features/chores/chore-sheet.ts";
import type { Chore } from "@taskhold/core/features/chores/chores.api.ts";
import { useChoreActions, useManageChores } from "@taskhold/core/features/chores/chores.hooks.ts";
import { choreQuery } from "@taskhold/core/features/chores/chores.queries.ts";
import { AssigneeMark } from "./AssigneeMark.tsx";
import type { Member } from "./ChoreFields.tsx";
import { ChoreForm } from "./ChoreForm.tsx";

export function ChoreSheet({
  chore,
  members,
  viewer,
  today,
  onComplete,
  onUndo,
  onClose,
}: {
  chore: Chore | null;
  members: Member[];
  viewer: PersonSummary;
  today: string;
  onComplete: (chore: Chore) => void;
  onUndo: (choreId: string, entryId: string) => void;
  onClose: () => void;
}) {
  return (
    <Sheet open={chore !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent>
        {chore && (
          <SheetBody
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
  onUndo: (choreId: string, entryId: string) => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState<Chore | null>(null);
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
                const openedBy = openedByOf(event);
                flushSync(() => setEditing(chore));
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
              save(editing, input);
              setEditing(null);
            }}
            footer={
              <Button
                type="button"
                variant="destructive-ghost"
                size="xl"
                className="mt-2 rounded-2xl"
                onClick={() => {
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
          onUndo={(entryId) => onUndo(chore.id, entryId)}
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
  onUndo: (entryId: string) => void;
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
        When it's due, who it's for, its notes, and who did it lately.
      </DrawerDescription>
      <ChoreFacts chore={chore} facts={view.facts} />
      {chore.notes && <NotesText>{chore.notes}</NotesText>}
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
        <MainAction
          title="Mark done"
          sub={primary.sub}
          onClick={() => {
            onComplete();
            onClose();
          }}
        />
      ) : (
        <MainActionDone title={primary.title} detail={primary.detail ?? null} />
      )}

      <OtherActions
        others={others}
        explainer={view.explainer}
        onPick={(action) => {
          actions[action](chore, today);
          onClose();
        }}
      />
    </div>
  );
}

function ChoreHistory({
  history,
  isPending,
  onUndo,
}: {
  history: ChoreSheetView["history"];
  isPending: boolean;
  onUndo: (entryId: string) => void;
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
              {line.undoable && <UndoButton onClick={() => onUndo(line.id)} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
