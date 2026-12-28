import { useRef, useState } from "react";
import { flushSync } from "react-dom";

import { cn } from "cn";

import {
  Sheet,
  SHEET_BODY,
  SHEET_ICON_BUTTON,
  SheetContent,
  SheetEyebrow,
} from "@/components/layout/Sheet.tsx";
import { Fact } from "@/components/layout/Fact.tsx";
import { MainAction, MainActionDone } from "@/components/layout/MainAction.tsx";
import { TwoLineButton } from "@/components/layout/TwoLineButton.tsx";
import { BroomIcon, LockIcon, PencilSimpleIcon } from "@/components/icons.ts";
import { Button } from "@/components/ui/button";
import { DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { formFocusTarget, openedByOf } from "@/lib/form-focus.ts";

import { todoDue } from "../todo-board.ts";
import { todoSheet, type TodoSheetView } from "../todo-sheet.ts";
import type { Todo, TodoInput } from "../todos.api.ts";
import { TodoForm } from "./TodoForm.tsx";

/**
 * A to-do, read first: its title and notes, Mark done under the thumb, then moving it to the
 * household's chores. The pencil turns the sheet into the form to change or delete it.
 */
export function TodoSheet({
  todo,
  today,
  onSave,
  onDone,
  onSkip,
  onPutOff,
  onTakeBack,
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
  /** Moves a repeating one to its next time */
  onSkip: (todo: Todo) => void;
  /** Moves it to tomorrow */
  onPutOff: (todo: Todo) => void;
  /** Takes back a repeating one's latest tick or skip */
  onTakeBack: (todo: Todo) => void;
  onDelete: () => void;
  /** Makes the to-do a household chore */
  onMove: (todo: Todo) => void;
  onClose: () => void;
}) {
  return (
    <Sheet open={todo !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent>
        {todo && (
          <SheetBody
            // Fresh state for each to-do
            key={todo.id}
            todo={todo}
            today={today}
            onSave={onSave}
            onDone={onDone}
            onSkip={onSkip}
            onPutOff={onPutOff}
            onTakeBack={onTakeBack}
            onDelete={onDelete}
            onMove={onMove}
            onClose={onClose}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function SheetBody({
  todo,
  today,
  onSave,
  onDone,
  onSkip,
  onPutOff,
  onTakeBack,
  onDelete,
  onMove,
  onClose,
}: {
  todo: Todo;
  today: string;
  onSave: (changes: TodoInput) => void;
  onDone: (todo: Todo) => void;
  onSkip: (todo: Todo) => void;
  onPutOff: (todo: Todo) => void;
  onTakeBack: (todo: Todo) => void;
  onDelete: () => void;
  onMove: (todo: Todo) => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <>
      <SheetEyebrow
        icon={LockIcon}
        actions={
          !editing && (
            <button
              type="button"
              aria-label={`Change ${todo.name}`}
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
        {editing ? "Change to-do" : "To-do · only you"}
      </SheetEyebrow>

      {editing ? (
        <div className={cn("overflow-y-auto", SHEET_BODY)}>
          <DrawerTitle className="sr-only">Change {todo.name}</DrawerTitle>
          <DrawerDescription className="sr-only">Only you can see this.</DrawerDescription>
          <TodoForm
            initial={{
              name: todo.name,
              notes: todo.notes,
              dueOn: todo.dueOn,
              repeat: todo.repeat,
            }}
            submitLabel="Save changes"
            formRef={formRef}
            onSubmit={(input) => {
              onSave(input);
              setEditing(false);
            }}
            footer={
              <Button
                type="button"
                variant="destructive-ghost"
                size="xl"
                className="rounded-2xl"
                onClick={() => {
                  onDelete();
                  onClose();
                }}
              >
                Delete to-do
              </Button>
            }
          />
        </div>
      ) : (
        <ReadView
          todo={todo}
          today={today}
          onDone={() => onDone(todo)}
          onOther={{ skip: () => onSkip(todo), putOff: () => onPutOff(todo) }}
          onTakeBack={() => onTakeBack(todo)}
          onMove={() => onMove(todo)}
          onClose={onClose}
        />
      )}
    </>
  );
}

function ReadView({
  todo,
  today,
  onDone,
  onOther,
  onTakeBack,
  onMove,
  onClose,
}: {
  todo: Todo;
  today: string;
  onDone: () => void;
  onOther: Record<TodoSheetView["others"][number]["action"], () => void>;
  onTakeBack: () => void;
  onMove: () => void;
  onClose: () => void;
}) {
  const view = todoSheet(todo, {
    today,
    now: Temporal.Now.instant(),
    timeZone: Temporal.Now.timeZoneId(),
  });
  const { facts, primary, others, latest } = view;
  const due = todoDue(todo, today);
  const line = facts ? null : due.line;
  const then = (act: () => void) => () => {
    act();
    onClose();
  };

  return (
    <div className={cn("overflow-y-auto", SHEET_BODY, "pt-1")}>
      <DrawerTitle className="text-[2rem] leading-[1.05] break-words">{todo.name}</DrawerTitle>
      <DrawerDescription className={cn("mt-2 text-sm", line === null && "sr-only")}>
        {line !== null ? (
          <span
            className={cn("font-[650]", due.late ? "text-destructive" : "text-muted-foreground")}
          >
            {line}
          </span>
        ) : (
          "Only you can see this."
        )}
      </DrawerDescription>
      {facts && (
        <dl className="mt-5 grid grid-cols-2 gap-2">
          <Fact label="Due">
            <span className={cn(facts.due.late && "text-destructive")}>{facts.due.text}</span>
          </Fact>
          <Fact label="Last done">{facts.lastDone}</Fact>
          <Fact label="Repeat" wide>
            {facts.repeat}
          </Fact>
        </dl>
      )}
      {todo.notes && (
        <p className="mt-4 rounded-2xl bg-muted px-4 py-3 text-[0.9375rem] whitespace-pre-wrap">
          {todo.notes}
        </p>
      )}

      <div className="mt-5">
        {primary.kind === "button" ? (
          <MainAction title={primary.title} sub={primary.sub} onClick={then(onDone)} />
        ) : (
          <MainActionDone title={primary.title} detail={primary.detail} />
        )}
      </div>

      {latest && (
        <div className="mt-2 flex min-h-14 items-center gap-3 px-1 py-2">
          <span className="min-w-0 flex-1 text-sm">
            <span className="block font-[650]">{latest.what}</span>
            <span className="block text-[0.8125rem] text-muted-foreground">{latest.when}</span>
          </span>
          <Button variant="secondary" size="sm" className="after:-inset-y-2" onClick={onTakeBack}>
            Undo
          </Button>
        </div>
      )}

      {others.length > 0 && (
        <div className={cn("mt-2 grid gap-2", others.length > 1 && "grid-cols-2")}>
          {others.map((other) => (
            <TwoLineButton
              key={other.action}
              title={other.title}
              sub={other.sub}
              onClick={then(onOther[other.action])}
            />
          ))}
        </div>
      )}

      <Button
        variant="secondary"
        size="xl"
        className="mt-2 w-full rounded-2xl"
        // Gone from the to-dos straight away, and sent once its Undo has passed
        onClick={then(onMove)}
      >
        <BroomIcon aria-hidden />
        Move to chores
      </Button>
      <p className="mt-2 px-1 text-[0.8125rem] text-pretty text-muted-foreground">{view.moving}</p>
    </div>
  );
}
