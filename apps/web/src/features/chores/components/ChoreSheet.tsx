import { useQuery } from "@tanstack/react-query";
import { useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";

import {
  SHEET_BODY,
  SHEET_ICON_BUTTON,
  SheetContent,
  SheetEyebrow,
} from "@/components/layout/Sheet.tsx";
import { BroomIcon, CheckIcon, PencilSimpleIcon } from "@/components/icons.ts";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Spinner } from "@/components/ui/spinner";
import { daysBetween, pastDateLabel, rowDueLabel, shortDate } from "@/lib/dates.ts";
import { formFocusTarget, openedByOf } from "@/lib/form-focus.ts";
import { youOrFirstName, type PersonSummary } from "@/lib/shared-with.ts";
import { cn } from "cn";

import { canUndoNewest, choreActions } from "../chore-actions.ts";
import { repeatLabel } from "../chore-dates.ts";
import type { Chore } from "../chores.api.ts";
import { useChoreActions, useManageChores } from "../chores.hooks.ts";
import { choreQuery } from "../chores.queries.ts";
import { AssigneeMark } from "./AssigneeMark.tsx";
import { ChoreForm, type Member } from "./ChoreForm.tsx";
import { m } from "@/paraglide/messages.js";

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
    <Drawer open={chore !== null} onOpenChange={(open) => !open && onClose()}>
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
    </Drawer>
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
              aria-label={m.chores_change_named({ name: chore.name })}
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
        {editing ? m.chores_change_chore() : m.chores_eyebrow()}
      </SheetEyebrow>

      {editing ? (
        <div className={cn("overflow-y-auto", SHEET_BODY)}>
          <DrawerTitle className="sr-only">
            {m.chores_change_named({ name: chore.name })}
          </DrawerTitle>
          <DrawerDescription className="sr-only">{m.chores_change_description()}</DrawerDescription>
          <ChoreForm
            initial={{
              name: chore.name,
              repeat: chore.repeat,
              dueOn: chore.dueOn,
              assigneeId: chore.assignee?.id ?? null,
            }}
            members={members}
            viewerId={viewer.id}
            submitLabel={m.chores_save_changes()}
            formRef={formRef}
            onSubmit={(input) => {
              save(chore, input);
              setEditing(false);
            }}
            footer={
              <Button
                variant="secondary"
                size="xl"
                onClick={() => {
                  // Gone from the list straight away, with a moment to undo before it's deleted
                  remove(chore);
                  onClose();
                }}
              >
                {m.chores_delete_chore()}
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
  return (
    <div className={cn("overflow-y-auto", SHEET_BODY, "pt-1")}>
      <DrawerTitle className="text-[2rem] leading-[1.05] break-words">{chore.name}</DrawerTitle>
      <DrawerDescription className="sr-only">{m.chores_sheet_description()}</DrawerDescription>
      <ChoreFacts chore={chore} viewerId={viewer.id} today={today} />
      <ChoreActionButtons
        chore={chore}
        viewer={viewer}
        today={today}
        onComplete={onComplete}
        onClose={onClose}
      />
      <ChoreHistory choreId={chore.id} viewerId={viewer.id} today={today} onUndo={onUndo} />
    </div>
  );
}

/** "You", a first name, or "Someone who left" */
function who(person: PersonSummary | null | undefined, viewerId: string): string {
  return person ? youOrFirstName(person, viewerId) : m.chores_someone_who_left();
}

/** Due, repeat, who it's for and when it was last done, in four tiles */
function ChoreFacts({ chore, viewerId, today }: { chore: Chore; viewerId: string; today: string }) {
  const due = !chore.done && chore.dueOn ? chore.dueOn : null;
  const late = due !== null && daysBetween(today, due) < 0;
  const last = chore.lastCompletion;
  return (
    <dl className="mt-5 grid grid-cols-2 gap-2">
      <Fact label={m.chores_due_label()}>
        {chore.done ? (
          m.common_done()
        ) : due ? (
          <span className={cn(late && "text-destructive")}>
            {rowDueLabel(due, today) ?? m.chores_today()}
          </span>
        ) : (
          m.chores_no_date()
        )}
      </Fact>
      <Fact label={m.chores_fact_repeat()}>
        {chore.repeat ? repeatLabel(chore.repeat) : m.chores_repeat_once()}
      </Fact>
      <Fact label={m.chores_assigned_to()}>
        {chore.assignee ? (
          <span className="flex items-center gap-2">
            <UserAvatar
              name={chore.assignee.name}
              image={chore.assignee.image}
              size="sm"
              className="data-[size=sm]:size-6"
            />
            <span className="truncate">{who(chore.assignee, viewerId)}</span>
          </span>
        ) : (
          m.chores_anyone()
        )}
      </Fact>
      <Fact label={m.chores_fact_last_done()}>
        {last && !last.skipped ? (
          <span className="first-letter:uppercase">{pastDateLabel(last.completedOn, today)}</span>
        ) : (
          m.chores_not_yet()
        )}
      </Fact>
    </dl>
  );
}

/** Mark done (or that it's done today), then Skip this time and Put off when they apply */
function ChoreActionButtons({
  chore,
  viewer,
  today,
  onComplete,
  onClose,
}: {
  chore: Chore;
  viewer: PersonSummary;
  today: string;
  onComplete: () => void;
  onClose: () => void;
}) {
  const actions = useChoreActions(viewer);
  const { markDone: marking, skip: skipping, putOff: puttingOff } = choreActions(chore, today);
  return (
    <div className="mt-5">
      {marking ? (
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
            {m.chores_mark_done()}
          </span>
          {marking.dueOn && (
            <span className="text-[0.8125rem] font-medium opacity-80">
              {m.chores_next_due({ date: shortDate(marking.dueOn) })}
            </span>
          )}
        </Button>
      ) : (
        <div className="flex min-h-16 flex-col items-center justify-center rounded-2xl bg-area-tint px-4 py-2.5 text-center">
          <span className="flex items-center gap-2 font-[750] text-area-fg">
            <CheckIcon weight="bold" aria-hidden className="size-5" />
            {m.chores_done_today()}
          </span>
          <span className="text-[0.8125rem] text-muted-foreground">{m.chores_marking_again()}</span>
        </div>
      )}

      {(skipping || puttingOff) && (
        <>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {skipping && (
              <TwoLineButton
                title={m.chores_skip_this_time()}
                sub={m.chores_next_due({ date: shortDate(skipping.dueOn) })}
                onClick={() => {
                  actions.skip(chore, today);
                  onClose();
                }}
              />
            )}
            {puttingOff && (
              <TwoLineButton
                title={m.chores_put_off()}
                sub={m.due_tomorrow()}
                onClick={() => {
                  actions.putOff(chore, today);
                  onClose();
                }}
              />
            )}
          </div>
          <p className="mt-2 px-1 text-[0.8125rem] text-muted-foreground">
            {[skipping && m.chores_skip_hint(), puttingOff && m.chores_put_off_hint()]
              .filter(Boolean)
              .join(" ")}
          </p>
        </>
      )}
    </div>
  );
}

/** Who did it or skipped it lately, newest first; the newest can be undone for a short while */
function ChoreHistory({
  choreId,
  viewerId,
  today,
  onUndo,
}: {
  choreId: string;
  viewerId: string;
  today: string;
  onUndo: () => void;
}) {
  const { data: detail, isPending } = useQuery(choreQuery(choreId));
  const history = detail?.history ?? [];
  const newestUndoable = canUndoNewest(history, Temporal.Now.instant());
  return (
    <section className="mt-7" aria-labelledby="chore-history">
      <div className="flex items-baseline justify-between">
        <h3 id="chore-history" className="text-sm font-[750]">
          {m.chores_history()}
        </h3>
        {history.length > 1 && (
          <span className="text-[0.8125rem] text-muted-foreground">{m.chores_newest_first()}</span>
        )}
      </div>
      {isPending ? (
        <div className="flex justify-center py-6">
          <Spinner aria-label={m.common_loading()} />
        </div>
      ) : history.length === 0 ? (
        <p className="py-3 text-sm text-muted-foreground">{m.chores_not_done_yet()}</p>
      ) : (
        <ul className="mt-1">
          {history.map((completion, index) => {
            const at = Temporal.Instant.from(completion.createdAt);
            const undoable = index === 0 && newestUndoable;
            return (
              <li
                key={completion.id}
                className="flex min-h-14 items-center gap-3 border-b border-border py-2 last:border-b-0"
              >
                <AssigneeMark
                  person={
                    completion.completedBy && { name: completion.completedBy.name, image: null }
                  }
                />
                <span className="min-w-0 flex-1 text-sm">
                  <span className="block font-[650]">
                    {completion.skipped
                      ? m.chores_history_skipped({ name: who(completion.completedBy, viewerId) })
                      : m.chores_history_done({ name: who(completion.completedBy, viewerId) })}
                  </span>
                  <span className="block text-[0.8125rem] text-muted-foreground">
                    {whenDone(at, completion.completedOn, today)}
                  </span>
                </span>
                {undoable && (
                  <Button variant="secondary" size="sm" onClick={onUndo}>
                    {m.common_undo()}
                  </Button>
                )}
              </li>
            );
          })}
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

/** "Today, 08:14", "Yesterday, 19:02", "Sat 14 Nov, 10:30" */
function whenDone(at: Temporal.Instant, completedOn: string, today: string): string {
  const time = at
    .toZonedDateTimeISO(Temporal.Now.timeZoneId())
    .toLocaleString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const days = daysBetween(completedOn, today);
  const date =
    days <= 0 ? m.chores_today() : days === 1 ? m.row_due_yesterday() : shortDate(completedOn);
  return m.chores_when_done({ date, time });
}
