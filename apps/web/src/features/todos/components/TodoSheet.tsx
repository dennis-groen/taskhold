import { useRef, useState } from "react";
import { flushSync } from "react-dom";

import { cn } from "cn";

import {
  SHEET_BODY,
  SHEET_ICON_BUTTON,
  SheetContent,
  SheetEyebrow,
} from "@/components/layout/Sheet.tsx";
import { BroomIcon, CheckIcon, LockIcon, PencilSimpleIcon } from "@/components/icons.ts";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { daysBetween, rowDueLabel } from "@/lib/dates.ts";
import { formFocusTarget, openedByOf } from "@/lib/form-focus.ts";

import type { Todo, TodoInput } from "../todos.api.ts";
import { TodoForm } from "./TodoForm.tsx";
import { m } from "@/paraglide/messages.js";

/**
 * A to-do, read first: its title and notes, Mark done under the thumb, then moving it to the
 * household's chores or deleting it. The pencil turns the sheet into the form to change it.
 */
export function TodoSheet({
  todo,
  today,
  onSave,
  onDone,
  onDelete,
  onMove,
  onClose,
}: {
  /** The to-do to show; null keeps the sheet closed */
  todo: Todo | null;
  today: string;
  onSave: (changes: TodoInput) => void;
  /** Ticks it, or unticks a done one */
  onDone: (todo: Todo) => void;
  onDelete: () => void;
  /** Makes the to-do a household chore */
  onMove: (todo: Todo) => void;
  onClose: () => void;
}) {
  return (
    <Drawer open={todo !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent>
        {todo && (
          <SheetBody
            // Fresh state for each to-do
            key={todo.id}
            todo={todo}
            today={today}
            onSave={onSave}
            onDone={onDone}
            onDelete={onDelete}
            onMove={onMove}
            onClose={onClose}
          />
        )}
      </SheetContent>
    </Drawer>
  );
}

function SheetBody({
  todo,
  today,
  onSave,
  onDone,
  onDelete,
  onMove,
  onClose,
}: {
  todo: Todo;
  today: string;
  onSave: (changes: TodoInput) => void;
  onDone: (todo: Todo) => void;
  onDelete: () => void;
  onMove: (todo: Todo) => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const late = !todo.done && todo.dueOn !== null && daysBetween(today, todo.dueOn) < 0;

  return (
    <>
      <SheetEyebrow
        icon={LockIcon}
        actions={
          !editing && (
            <button
              type="button"
              aria-label={m.todos_change_named({ name: todo.name })}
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
        {editing ? m.todos_change_todo() : m.todos_eyebrow()}
      </SheetEyebrow>

      {editing ? (
        <div className={cn("overflow-y-auto", SHEET_BODY)}>
          <DrawerTitle className="sr-only">{m.todos_change_named({ name: todo.name })}</DrawerTitle>
          <DrawerDescription className="sr-only">{m.todos_only_you_can_see()}</DrawerDescription>
          <TodoForm
            initial={{ name: todo.name, notes: todo.notes, dueOn: todo.dueOn }}
            submitLabel={m.todos_save_changes()}
            formRef={formRef}
            onSubmit={(input) => {
              onSave(input);
              setEditing(false);
            }}
          />
        </div>
      ) : (
        <div className={cn("overflow-y-auto", SHEET_BODY, "pt-1")}>
          <DrawerTitle className="text-[2rem] leading-[1.05] break-words">{todo.name}</DrawerTitle>
          <DrawerDescription className={cn("mt-2 text-sm", !todo.dueOn && "sr-only")}>
            {todo.dueOn ? (
              <span
                className={cn("font-[650]", late ? "text-destructive" : "text-muted-foreground")}
              >
                {dueLine(todo.dueOn, today)}
              </span>
            ) : (
              m.todos_only_you_can_see()
            )}
          </DrawerDescription>
          {todo.notes && (
            <p className="mt-4 rounded-2xl bg-muted px-4 py-3 text-[0.9375rem] whitespace-pre-wrap">
              {todo.notes}
            </p>
          )}

          <Button
            size="xl"
            className="mt-5 h-16 w-full rounded-2xl text-[1.0625rem] font-[750]"
            onClick={() => {
              onDone(todo);
              onClose();
            }}
          >
            <CheckIcon weight="bold" aria-hidden className="size-5" />
            {todo.done ? m.todos_mark_not_done() : m.todos_mark_done()}
          </Button>

          <Button
            variant="secondary"
            size="xl"
            className="mt-2 w-full rounded-2xl"
            onClick={() => {
              // Gone from the to-dos straight away, and sent once there is a connection
              onMove(todo);
              onClose();
            }}
          >
            <BroomIcon aria-hidden />
            {m.todos_move_to_chores()}
          </Button>
          <p className="mt-2 px-1 text-[0.8125rem] text-pretty text-muted-foreground">
            {m.todos_move_hint()}
            {todo.notes && m.todos_move_hint_notes()}
          </p>

          <Button
            variant="ghost"
            size="xl"
            className="mt-4 w-full rounded-2xl text-destructive hover:text-destructive"
            onClick={() => {
              onDelete();
              onClose();
            }}
          >
            {m.todos_delete()}
          </Button>
        </div>
      )}
    </>
  );
}

/** "Due today", "Due tomorrow", "Due Sat 21 Nov", "Was due yesterday", "3 days late" */
function dueLine(dueOn: string, today: string): string {
  const label = rowDueLabel(dueOn, today);
  if (label === null) return m.todos_due_today();
  const days = daysBetween(today, dueOn);
  if (days === -1) return m.todos_was_due_yesterday();
  if (days === 1) return m.todos_due_tomorrow();
  return days < 0 ? label : m.todos_due_on({ date: label });
}
