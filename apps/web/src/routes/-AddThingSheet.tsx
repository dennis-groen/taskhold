import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  useRef,
  useState,
  type ClipboardEvent,
  type MouseEvent,
  type ReactNode,
  type RefObject,
  type SubmitEvent,
} from "react";

import { FieldError } from "@/components/FieldError.tsx";
import {
  BasketIcon,
  BroomIcon,
  ListChecksIcon,
  LockIcon,
  XIcon,
  type Icon,
} from "@/components/icons.ts";
import { Sheet, SheetContent, SHEET_ICON_BUTTON } from "@/components/layout/Sheet.tsx";
import { NameField } from "@/components/NameField.tsx";
import { Button } from "@/components/ui/button";
import { DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { ChoreFields, type Member } from "@/features/chores/components/ChoreFields.tsx";
import { ItemDetails } from "@/features/shopping/components/ItemDetails.tsx";
import { TodoFields } from "@/features/todos/components/TodoFields.tsx";
import { keepFocus } from "@/lib/keep-focus.ts";
import { KIND_AREA } from "@/lib/theme.ts";
import { useFieldErrors } from "@/lib/use-field-errors.ts";
import { ABOVE_KEYBOARD, aboveKeyboard, useKeyboardOffset } from "@/lib/use-keyboard-offset.ts";
import { useTrips } from "@taskhold/core/features/away/away.hooks.ts";
import { dueOnceHome } from "@taskhold/core/features/chores/chore-dates.ts";
import { choreInputOf } from "@taskhold/core/features/chores/chore-draft.ts";
import { useManageChores } from "@taskhold/core/features/chores/chores.hooks.ts";
import {
  useAddingItems,
  type AddingItems,
} from "@taskhold/core/features/shopping/item-adding.hooks.ts";
import { MAX_TYPED, withPasted } from "@taskhold/core/features/shopping/several-items.ts";
import { useAddTarget } from "@taskhold/core/features/shopping/shopping.hooks.ts";
import { listQuery, listsQuery } from "@taskhold/core/features/shopping/shopping.queries.ts";
import { tripOf } from "@taskhold/core/features/shopping/shopping-trip.ts";
import {
  draftOnDay,
  keptDraft,
  newDraft,
  openedDraft,
  unfinishedWords,
  type AddDraft,
} from "@taskhold/core/features/today/add-draft.ts";
import {
  ADD_WORDS,
  nameProblem,
  showsOn,
  TASK_WORDS,
  whoWillSee,
  type AddKind,
  type AddPage,
  type AddTask,
} from "@taskhold/core/features/today/add-thing.ts";
import { todoInputOf } from "@taskhold/core/features/todos/todo-draft.ts";
import { useManageTodos } from "@taskhold/core/features/todos/todos.hooks.ts";
import { notifyAction } from "@taskhold/core/lib/feedback.ts";
import type { PersonSummary } from "@taskhold/core/lib/shared-with.ts";
import { useToday } from "@taskhold/core/lib/use-today.ts";
import { cn } from "cn";

const KINDS: { kind: AddKind; icon: Icon }[] = [
  { kind: "item", icon: BasketIcon },
  { kind: "chore", icon: BroomIcon },
  { kind: "todo", icon: ListChecksIcon },
];

export type AddingThing = {
  open: boolean;
  draft: AddDraft;
  unfinished: string | null;
  start: () => void;
  change: (changes: Partial<AddDraft>) => void;
  keep: () => void;
  drop: () => void;
};

export function useAddingThing(page: AddPage): AddingThing {
  const today = useToday();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(() => newDraft(page, today));
  const draft = draftOnDay(saved, today);
  const change = (changes: Partial<AddDraft>) =>
    setSaved((current) => ({ ...draftOnDay(current, today), ...changes }));
  return {
    open,
    draft,
    unfinished: open ? null : unfinishedWords(draft),
    start: () => {
      setSaved(openedDraft(draft, page, today));
      setOpen(true);
    },
    change,
    keep: () => {
      setSaved(keptDraft(draft));
      setOpen(false);
    },
    drop: () => {
      change({ over: true });
      setOpen(false);
    },
  };
}

type Household = { page: AddPage; members: Member[]; viewer: PersonSummary };

export function AddThingSheet({ adding, ...household }: Household & { adding: AddingThing }) {
  const nameRef = useRef<HTMLElement>(null);
  const keyboard = useKeyboardOffset(adding.open);
  const { title } = ADD_WORDS[adding.draft.kind];
  return (
    <Sheet open={adding.open} onOpenChange={(open) => !open && adding.keep()}>
      <SheetContent
        initialFocus={nameRef}
        style={aboveKeyboard(keyboard)}
        className={ABOVE_KEYBOARD}
      >
        <DrawerTitle className="sr-only">New {title.toLowerCase()}</DrawerTitle>
        <DrawerDescription className="sr-only">
          An item for a shopping list, a chore for the household, or a to-do only you see.
        </DrawerDescription>
        <AddThingForm adding={adding} nameRef={nameRef} {...household} />
      </SheetContent>
    </Sheet>
  );
}

function AddThingForm({
  adding,
  nameRef,
  page,
  members,
  viewer,
}: Household & { adding: AddingThing; nameRef: RefObject<HTMLElement | null> }) {
  const { draft, change, drop } = adding;
  const { kind, text } = draft;
  const today = useToday();
  const { data: lists = [] } = useQuery(listsQuery());
  const { target = null, pick } = useAddTarget(lists);
  const { data: list } = useQuery({ ...listQuery(target?.id ?? ""), enabled: target !== null });
  const items = useAddingItems(target?.id ?? null, viewer, { text, onChange: change });
  const save = useSaveTask({ page, members, viewer, today });
  const errors = useFieldErrors<"name">();
  const words = ADD_WORDS[kind];
  const problemWithName = (message: string) =>
    errors.show({ field: "name", message }, nameRef.current);

  function type(typed: string) {
    errors.clear();
    items.type(typed);
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (kind === "item") {
      const next = items.submit();
      if (next === "say-what") problemWithName(words.nameless);
      if (next === "close") drop();
      return;
    }
    const problem = nameProblem(kind, text);
    if (problem) {
      problemWithName(problem);
      return;
    }
    save(kind, draft);
    drop();
  }

  function paste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const { value, selectionStart: from, selectionEnd: to } = event.currentTarget;
    const pasted = withPasted({ value, from, to }, event.clipboardData.getData("text"));
    if (kind !== "item" || pasted === null) return;
    event.preventDefault();
    type(pasted);
  }

  const who = whoWillSee(kind, {
    others: members.filter(({ id }) => id !== viewer.id),
    inTheShop: list ? tripOf(list, viewer.id).others : [],
  });

  return (
    <form
      noValidate
      onSubmit={submit}
      data-area={KIND_AREA[kind]}
      className="flex min-h-0 flex-col px-5 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] short:pt-2 short:pb-3"
    >
      <div className="flex flex-none items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="max-h-[5.75rem] overflow-y-auto">
            <NameField
              big
              inputRef={nameRef}
              aria-label={words.title}
              placeholder={kind === "item" && items.started ? "Anything else?" : words.placeholder}
              value={text}
              onChange={type}
              onPaste={paste}
              maxLength={kind === "item" ? MAX_TYPED : TASK_WORDS[kind].longest}
              enterKeyHint={kind === "item" ? "enter" : "done"}
              {...errors.describe("name")}
            />
          </div>
          <FieldError error={errors.messageFor("name")} className="mt-1" />
        </div>
        <button
          type="button"
          aria-label={unfinishedWords(draft) ? "Close and discard" : "Close"}
          onClick={drop}
          className={cn(SHEET_ICON_BUTTON, "-mr-2")}
        >
          <XIcon weight="bold" className="size-6" />
        </button>
      </div>

      <div className="-mx-5 mt-2 grid min-h-0 overflow-y-auto overscroll-contain px-5 py-1">
        <Pane shown={kind === "item"}>
          <ItemDetails
            lists={lists}
            target={target}
            onPickList={(listId) => {
              items.restart();
              pick(listId);
            }}
            chips={items.chips}
            chipsLabel={items.chipsLabel}
            chipsToggle={items.chipsToggle}
            onTapChip={(name) => {
              errors.clear();
              items.tap(name);
            }}
          />
        </Pane>
        <Pane shown={kind === "chore"}>
          <ChoreFields
            key={String(kind === "chore")}
            value={draft.chore}
            members={members}
            viewerId={viewer.id}
            today={today}
            next="First due"
            onChange={(chore) => change({ chore })}
          />
        </Pane>
        <Pane shown={kind === "todo"}>
          <TodoFields
            key={String(kind === "todo")}
            value={draft.todo}
            today={today}
            next="First due"
            onChange={(todo) => change({ todo })}
          />
        </Pane>
      </div>

      <Foot
        kind={kind}
        onKind={(next) => {
          errors.clear();
          change({ kind: next });
          nameRef.current?.focus();
        }}
        items={kind === "item" ? items : null}
        who={who}
        nameRef={nameRef}
      />
    </form>
  );
}

function useSaveTask({ page, members, viewer, today }: Household & { today: string }) {
  const navigate = useNavigate();
  const chores = useManageChores(members);
  const todos = useManageTodos();
  const trips = useTrips();
  const memberIds = members.map(({ id }) => id);

  function addChore({ text, chore }: AddDraft) {
    const input = choreInputOf(text, chore);
    chores.add(input);
    return {
      dueOn: dueOnceHome(input, { trips, memberIds, today }),
      assigneeId: input.assigneeId,
    };
  }

  function addTodo({ text, todo }: AddDraft) {
    const input = todoInputOf(text, todo);
    todos.add(input);
    return { dueOn: input.dueOn, assigneeId: null };
  }

  return (kind: AddTask, draft: AddDraft) => {
    const added = kind === "chore" ? addChore(draft) : addTodo(draft);
    if (showsOn(page, { kind, ...added }, { viewerId: viewer.id, today })) return;
    notifyAction(TASK_WORDS[kind].added, {
      label: "Open",
      onClick: () => void navigate({ to: TASK_PAGE[kind] }),
    });
  };
}

const TASK_PAGE = { chore: "/chores", todo: "/personal" } as const;

function Pane({ shown, children }: { shown: boolean; children: ReactNode }) {
  return (
    <div inert={!shown} className={cn("col-start-1 row-start-1 min-w-0", !shown && "invisible")}>
      {children}
    </div>
  );
}

function Foot({
  kind,
  onKind,
  items,
  who,
  nameRef,
}: {
  kind: AddKind;
  onKind: (kind: AddKind) => void;
  items: AddingItems | null;
  who: string;
  nameRef: RefObject<HTMLElement | null>;
}) {
  const line = items?.line ?? null;
  const asks = line?.kind === "asks";
  const thenType = (act?: () => void) => (event: MouseEvent) => {
    act?.();
    if (document.activeElement === event.currentTarget) nameRef.current?.focus();
  };
  return (
    <div className="mt-3 flex flex-none flex-col gap-3 short:mt-1 short:flex-row short:items-center">
      {asks ? (
        <p className="flex min-h-13 items-center font-[650] wrap-anywhere short:flex-1">
          {line.text}
        </p>
      ) : (
        <Kinds kind={kind} onKind={onKind} />
      )}
      <div className="flex min-h-12 items-center gap-3 short:flex-1">
        {asks ? (
          <span className="flex flex-1 justify-end">
            <Button
              type="button"
              variant="secondary"
              size="xl"
              onMouseDown={keepFocus}
              onClick={thenType(items?.addAnyway)}
              className="rounded-[18px]"
            >
              Add a new row
            </Button>
          </span>
        ) : (
          <FootLine
            text={line?.text ?? who}
            secret={kind === "todo"}
            onUndo={line?.kind === "added" ? thenType(items?.undo) : null}
          />
        )}
        <Button
          type="submit"
          size="xl"
          onMouseDown={keepFocus}
          className="shrink-0 rounded-[18px] px-5"
        >
          {items?.button ?? `Add ${ADD_WORDS[kind].title.toLowerCase()}`}
        </Button>
      </div>
      <output className="sr-only">{items?.said}</output>
    </div>
  );
}

function FootLine({
  text,
  secret,
  onUndo,
}: {
  text: string;
  secret: boolean;
  onUndo: ((event: MouseEvent) => void) | null;
}) {
  return (
    <>
      <span className="flex min-w-0 flex-1 items-center gap-2 text-sm font-[600] text-muted-foreground">
        {secret && <LockIcon aria-hidden weight="bold" className="size-4 shrink-0" />}
        <span className="line-clamp-3 min-w-0 text-balance wrap-anywhere">{text}</span>
      </span>
      {onUndo && (
        <Button
          type="button"
          variant="ghost"
          size="lg"
          onMouseDown={keepFocus}
          onClick={onUndo}
          className="shrink-0 px-3 text-area-fg"
        >
          Undo
        </Button>
      )}
    </>
  );
}

function Kinds({ kind, onKind }: { kind: AddKind; onKind: (kind: AddKind) => void }) {
  return (
    <fieldset className="flex rounded-[16px] bg-muted p-1 short:flex-1">
      <legend className="sr-only">Add a</legend>
      {KINDS.map(({ kind: option, icon: KindIcon }) => (
        <button
          key={option}
          type="button"
          aria-pressed={kind === option}
          onMouseDown={keepFocus}
          onClick={() => onKind(option)}
          className={cn(
            "flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-[12px] text-[0.9375rem] font-[700] outline-none transition-[background-color,color,box-shadow] duration-200 ease-(--ease-out) focus-visible:ring-3 focus-visible:ring-ring/80",
            kind === option
              ? "bg-card text-foreground shadow-[0_1px_3px_rgb(0_0_0/0.12)] dark:bg-foreground/15"
              : "text-muted-foreground",
          )}
        >
          <KindIcon
            aria-hidden
            weight="bold"
            className={cn("size-5 [@media(width<19rem)]:hidden", kind === option && "text-area-fg")}
          />
          {ADD_WORDS[option].title}
        </button>
      ))}
    </fieldset>
  );
}
