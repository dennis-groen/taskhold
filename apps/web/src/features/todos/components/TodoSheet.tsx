import { useId, useRef, useState } from "react";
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
import { MainAction, MainActionDone, UndoButton } from "@/components/layout/MainAction.tsx";
import { NotesText } from "@/components/layout/NotesText.tsx";
import { OtherActions } from "@/components/layout/OtherActions.tsx";
import { BroomIcon, LockIcon, PencilSimpleIcon } from "@/components/icons.ts";
import { Button } from "@/components/ui/button";
import { DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Switch } from "@/components/ui/switch";
import { onDay } from "@taskhold/core/lib/dates.ts";
import type { OtherAction } from "@taskhold/core/lib/sheet-words.ts";
import { formFocusTarget, openedByOf } from "@/lib/form-focus.ts";

import { todoDue } from "@taskhold/core/features/todos/todo-board.ts";
import { todoSheet, type TodoSheetView } from "@taskhold/core/features/todos/todo-sheet.ts";
import type { Todo, TodoInput } from "@taskhold/core/features/todos/todos.api.ts";
import { TodoForm } from "./TodoForm.tsx";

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
  todo: Todo | null;
  today: string;
  onSave: (opened: Todo, input: TodoInput) => void;
  onDone: (todo: Todo) => void;
  onSkip: (todo: Todo) => void;
  onPutOff: (todo: Todo) => void;
  onTakeBack: (todo: Todo) => void;
  onDelete: () => void;
  onMove: (todo: Todo, shareNotes: boolean) => void;
  onClose: () => void;
}) {
  return (
    <Sheet open={todo !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent>
        {todo && (
          <SheetBody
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
  onSave: (opened: Todo, input: TodoInput) => void;
  onDone: (todo: Todo) => void;
  onSkip: (todo: Todo) => void;
  onPutOff: (todo: Todo) => void;
  onTakeBack: (todo: Todo) => void;
  onDelete: () => void;
  onMove: (todo: Todo, shareNotes: boolean) => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState<Todo | null>(null);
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
                const openedBy = openedByOf(event);
                flushSync(() => setEditing(todo));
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
            todo={editing}
            submitLabel="Save changes"
            formRef={formRef}
            onSubmit={(input) => {
              onSave(editing, input);
              setEditing(null);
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
          onMove={(shareNotes) => onMove(todo, shareNotes)}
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
  onOther: Record<OtherAction["action"], () => void>;
  onTakeBack: () => void;
  onMove: (shareNotes: boolean) => void;
  onClose: () => void;
}) {
  const [shareNotes, setShareNotes] = useState(false);
  const shareId = useId();
  const view = todoSheet(todo, {
    today,
    now: Temporal.Now.instant(),
    timeZone: Temporal.Now.timeZoneId(),
    shareNotes,
  });
  const { facts } = view;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [takenBack, setTakenBack] = useState(false);
  const due = todoDue(todo, today);
  const line = facts ? null : due.line;
  const then = (act: () => void) => () => {
    act();
    onClose();
  };

  return (
    <div className={cn("overflow-y-auto", SHEET_BODY, "pt-1")}>
      <DrawerTitle
        ref={titleRef}
        tabIndex={-1}
        className="text-[2rem] leading-[1.05] break-words outline-none"
      >
        {todo.name}
      </DrawerTitle>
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
      {todo.notes && <NotesText>{todo.notes}</NotesText>}

      <TodoActionButtons
        view={view}
        onDone={then(onDone)}
        onOther={(action) => then(onOther[action])()}
        onTakeBack={() => {
          titleRef.current?.focus();
          onTakeBack();
          setTakenBack(true);
        }}
      />
      <p aria-live="polite" className="sr-only">
        {takenBack && facts && `Taken back. Due ${onDay(facts.due.text)}.`}
      </p>

      {todo.notes && (
        <div className="mt-5 flex items-center gap-4 px-1">
          <label htmlFor={shareId} className="min-w-0 flex-1 py-2 text-base font-[650]">
            Share the notes in Chores
          </label>
          <Switch
            id={shareId}
            checked={shareNotes}
            onCheckedChange={setShareNotes}
            className="after:-inset-y-3"
          />
        </div>
      )}
      <Button
        variant="secondary"
        size="xl"
        className={cn("w-full rounded-2xl", todo.notes ? "mt-2" : "mt-5")}
        onClick={then(() => onMove(shareNotes))}
      >
        <BroomIcon aria-hidden />
        Move to chores
      </Button>
      <p className="mt-2 px-1 text-[0.8125rem] text-pretty text-muted-foreground">{view.moving}</p>
    </div>
  );
}

function TodoActionButtons({
  view: { primary, latest, others, explainer },
  onDone,
  onOther,
  onTakeBack,
}: {
  view: TodoSheetView;
  onDone: () => void;
  onOther: (action: OtherAction["action"]) => void;
  onTakeBack: () => void;
}) {
  const doneNow = primary.kind === "done" && latest?.ticked;
  return (
    <div className="mt-5">
      {primary.kind === "button" ? (
        <MainAction title={primary.title} sub={primary.sub} onClick={onDone} />
      ) : (
        <MainActionDone
          title={primary.title}
          detail={primary.detail}
          onUndo={doneNow ? onTakeBack : undefined}
        />
      )}
      {latest && !doneNow && (
        <div className="mt-2 flex min-h-14 items-center gap-3 px-1 py-2">
          <span className="min-w-0 flex-1 text-sm">
            <span className="block font-[650]">{latest.what}</span>
            <span className="block text-[0.8125rem] text-muted-foreground">{latest.when}</span>
          </span>
          <UndoButton onClick={onTakeBack} />
        </div>
      )}
      <OtherActions others={others} explainer={explainer} onPick={onOther} />
    </div>
  );
}
