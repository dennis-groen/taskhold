import { useId, useRef, useState, type FormEvent, type RefObject } from "react";
import { flushSync } from "react-dom";

import { FieldError } from "@/components/FieldError.tsx";
import { BasketIcon, ForkKnifeIcon, PencilSimpleIcon, PlusIcon } from "@/components/icons.ts";
import {
  SHEET_BODY,
  SHEET_ICON_BUTTON,
  SheetContent,
  SheetEyebrow,
} from "@/components/layout/Sheet.tsx";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { shortDate } from "@/lib/dates.ts";
import { formFocusTarget, openedByOf } from "@/lib/form-focus.ts";
import { firstName } from "@/lib/shared-with.ts";
import { useFieldErrors } from "@/lib/use-field-errors.ts";
import { cn } from "cn";

import { lastListFirst, rememberList } from "../last-list.ts";
import type { MealCommands } from "../meal-commands.ts";
import { mealInputProblem, type MealField, type MealInput } from "../meal-input.ts";
import type { Cook, Meal, PlannedMeal } from "../meals.api.ts";
import { m } from "@/paraglide/messages.js";

type ShoppingList = { id: string; name: string };

/** The household's shopping lists, and putting lines on one of them (shopping's quick add rules) */
export type SendToList = {
  lists: ShoppingList[];
  send: (list: ShoppingList, lines: readonly string[]) => void;
};

/**
 * A planned lunch: its meal, who's cooking, the ingredients with Send to list, and moving it to
 * another day of its week, clearing the day or forgetting the meal. The pencil changes the meal
 * itself, for every day it's planned.
 */
export function MealSheet({
  planned,
  meal,
  ...rest
}: Omit<SheetProps, "planned" | "meal"> & {
  /** The planned meal to show; null keeps the sheet closed */
  planned: PlannedMeal | null;
  meal: Meal | undefined;
}) {
  // The day it showed last, which gets focus back when it closes: what opened it may be gone,
  // like the planning sheet
  const [shownDay, setShownDay] = useState<string | null>(null);
  if (planned && planned.day !== shownDay) setShownDay(planned.day);
  return (
    <Drawer
      open={planned !== null && meal !== undefined}
      onOpenChange={(open) => !open && rest.onClose()}
    >
      <SheetContent
        finalFocus={() =>
          document.querySelector<HTMLElement>(`button[data-day="${shownDay ?? ""}"]`) ?? true
        }
      >
        {planned && meal && (
          // Fresh state for each planned meal
          <SheetBody key={planned.id} planned={planned} meal={meal} {...rest} />
        )}
      </SheetContent>
    </Drawer>
  );
}

type SheetProps = {
  planned: PlannedMeal;
  meal: Meal;
  /** Every meal, so the form catches a name another one has */
  meals: readonly Meal[];
  /** The days of the planned meal's week, to move it to */
  weekDays: string[];
  /** The name of the meal planned on a day, if any */
  plannedOn: (day: string) => string | undefined;
  today: string;
  members: Cook[];
  sendToList: SendToList;
  commands: Omit<MealCommands, "plan">;
  onClose: () => void;
};

function SheetBody({
  planned,
  meal,
  meals,
  weekDays,
  plannedOn,
  today,
  members,
  sendToList,
  commands,
  onClose,
}: SheetProps) {
  const [editing, setEditing] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const pencilRef = useRef<HTMLButtonElement>(null);
  const listsRef = useRef<HTMLDivElement>(null);
  const [choosingList, setChoosingList] = useState(false);
  const dayName = weekdayOf(planned.day);

  function send(list: ShoppingList) {
    rememberList(list.id);
    sendToList.send(list, meal.ingredients);
    onClose();
  }

  /** Opens the form, focused on `field` when given, else as form-focus.ts decides */
  function startEditing(openedBy: ReturnType<typeof openedByOf>, field?: MealField) {
    flushSync(() => setEditing(true));
    const target = field && formRef.current?.querySelector<HTMLElement>(`[name="${field}"]`);
    (target || formFocusTarget(formRef.current, { forTyping: false, openedBy }))?.focus();
  }

  /** Back to the meal, with focus on the pencil the form replaced */
  function stopEditing() {
    flushSync(() => setEditing(false));
    pencilRef.current?.focus();
  }

  return (
    <>
      <SheetEyebrow
        icon={ForkKnifeIcon}
        actions={
          !editing && (
            <button
              ref={pencilRef}
              type="button"
              aria-label={m.meals_change_named({ name: meal.name })}
              onClick={(event) => startEditing(openedByOf(event))}
              className={SHEET_ICON_BUTTON}
            >
              <PencilSimpleIcon weight="bold" className="size-5" />
            </button>
          )
        }
      >
        {editing
          ? m.meals_change_meal()
          : m.meals_eyebrow({
              day: planned.day === today ? m.meals_today() : shortDate(planned.day),
            })}
      </SheetEyebrow>

      <div className={cn("overflow-y-auto", SHEET_BODY, "pt-1")}>
        {editing ? (
          <>
            <DrawerTitle className="sr-only">
              {m.meals_change_named({ name: meal.name })}
            </DrawerTitle>
            <DrawerDescription className="sr-only">
              {m.meals_change_description()}
            </DrawerDescription>
            <MealForm
              meal={meal}
              meals={meals}
              formRef={formRef}
              onSubmit={(input) => {
                commands.edit(meal.id, input);
                stopEditing();
              }}
              onCancel={stopEditing}
            />
          </>
        ) : (
          <>
            <DrawerTitle className="text-[2rem] leading-[1.05] break-words">
              {meal.name}
            </DrawerTitle>
            <DrawerDescription className="sr-only">
              {m.meals_lunch_on({
                date: Temporal.PlainDate.from(planned.day).toLocaleString("en-GB", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                }),
              })}
            </DrawerDescription>

            <Choices title={m.meals_whos_cooking()}>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="chip"
                  aria-pressed={planned.cook === null}
                  onClick={() => commands.setCook(planned.id, null)}
                >
                  {m.meals_nobody_yet()}
                </Button>
                {members.map((member) => (
                  <Button
                    key={member.id}
                    variant="chip"
                    aria-pressed={planned.cook?.id === member.id}
                    onClick={() => commands.setCook(planned.id, member)}
                    className="has-data-[slot=avatar]:pl-1.5"
                  >
                    <UserAvatar name={member.name} image={member.image} size="sm" />
                    {firstName(member.name)}
                  </Button>
                ))}
              </div>
            </Choices>

            <section className="mt-6">
              <h3 className="mb-2 text-sm font-[750]">{m.meals_ingredients()}</h3>
              {meal.ingredients.length > 0 ? (
                <ul className="rounded-2xl bg-muted px-4 py-3 text-[0.9375rem] leading-7">
                  {meal.ingredients.map((line, index) => (
                    // Lines can repeat, and never move on their own
                    <li key={`${index}-${line}`}>{line}</li>
                  ))}
                </ul>
              ) : (
                <>
                  <p className="text-[0.9375rem] text-muted-foreground">
                    {m.meals_no_ingredients()}
                  </p>
                  <Button
                    variant="soft"
                    size="xl"
                    className="mt-3 w-full"
                    onClick={(event) => startEditing(openedByOf(event), "ingredients")}
                  >
                    <PlusIcon aria-hidden weight="bold" />
                    {m.meals_add_ingredients()}
                  </Button>
                </>
              )}
              {meal.ingredients.length > 0 && sendToList.lists.length > 0 && !choosingList && (
                <Button
                  variant="soft"
                  size="xl"
                  className="mt-3 w-full"
                  onClick={() => {
                    const [only] = sendToList.lists;
                    if (sendToList.lists.length === 1 && only) {
                      send(only);
                      return;
                    }
                    // The button goes away, so focus moves to the first list
                    flushSync(() => setChoosingList(true));
                    listsRef.current?.querySelector("button")?.focus();
                  }}
                >
                  <BasketIcon aria-hidden weight="bold" />
                  {m.meals_send_to_list()}
                </Button>
              )}
              {choosingList && (
                <fieldset className="mt-4">
                  <legend className="mb-2 text-sm font-[750]">{m.meals_which_list()}</legend>
                  <div ref={listsRef} className="flex flex-wrap gap-2">
                    {lastListFirst(sendToList.lists).map((list) => (
                      <Button key={list.id} variant="chip" onClick={() => send(list)}>
                        {list.name}
                      </Button>
                    ))}
                  </div>
                </fieldset>
              )}
              {meal.ingredients.length > 0 && sendToList.lists.length === 0 && (
                <p className="mt-2 text-[0.8125rem] text-muted-foreground">
                  {m.meals_make_list_first()}
                </p>
              )}
            </section>

            {meal.note && (
              <section className="mt-6">
                <h3 className="mb-2 text-sm font-[750]">{m.meals_note()}</h3>
                <Note text={meal.note} />
              </section>
            )}

            <Choices title={m.meals_move_to()}>
              <div className="grid grid-cols-7 gap-1">
                {weekDays.map((date) => {
                  const here = date === planned.day;
                  const other = here ? undefined : plannedOn(date);
                  const day = Temporal.PlainDate.from(date);
                  return (
                    <Button
                      key={date}
                      variant="chip"
                      disabled={here}
                      // Shown as chosen, in the chip's own style (light and dark)
                      aria-pressed={here || undefined}
                      onClick={() => {
                        commands.move(planned.id, date);
                        onClose();
                      }}
                      className={cn(
                        "relative h-auto flex-col gap-0 rounded-xl px-0 py-1.5 text-[0.8125rem] leading-tight",
                        here && "disabled:opacity-100",
                      )}
                    >
                      {/* Read as "Move to Mon 30, swapping with Lasagne": the name holds what shows */}
                      {!here && <span className="sr-only">{m.meals_move_to_prefix()}</span>}
                      <span>
                        {day.toLocaleString("en-GB", { weekday: "short" })}
                        <span className="sr-only"> </span>
                      </span>
                      <span className="text-[0.9375rem] font-[750] tabular-nums">{day.day}</span>
                      <span className="sr-only">
                        {here
                          ? m.meals_planned_here()
                          : other
                            ? m.meals_swapping_with({ name: other })
                            : ""}
                      </span>
                      <span
                        aria-hidden
                        className={cn(
                          "mt-0.5 size-1.5 rounded-full",
                          other ? "bg-area-fg" : "bg-transparent",
                        )}
                      />
                    </Button>
                  );
                })}
              </div>
              <p className="mt-2 text-[0.8125rem] text-muted-foreground">{m.meals_dot_hint()}</p>
            </Choices>

            <div className="mt-6 border-t border-border pt-4">
              <Button
                variant="ghost"
                size="lg"
                className="w-full font-[650] text-muted-foreground"
                onClick={() => {
                  commands.clear(planned.id);
                  onClose();
                }}
              >
                {m.meals_clear_day({ day: dayName })}
              </Button>
              {!meal.forgotten && (
                <>
                  <Button
                    variant="ghost"
                    size="lg"
                    className="mt-1 w-full font-[650] text-muted-foreground"
                    aria-describedby={`${planned.id}-forget`}
                    onClick={() => {
                      commands.forget(meal.id);
                      onClose();
                    }}
                  >
                    {m.meals_forget({ name: meal.name })}
                  </Button>
                  <p
                    id={`${planned.id}-forget`}
                    className="mt-1 text-center text-[0.8125rem] text-muted-foreground"
                  >
                    {m.meals_forget_hint()}
                  </p>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
}

/** A group of choices, named by its legend */
function Choices({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="mt-6">
      <legend className="mb-2 text-sm font-[750]">{title}</legend>
      {children}
    </fieldset>
  );
}

/** "Thursday" */
function weekdayOf(day: string): string {
  return Temporal.PlainDate.from(day).toLocaleString("en-GB", { weekday: "long" });
}

/** The note, with a link to a recipe as a link. Only web addresses become links. */
function Note({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/\S+)/u);
  return (
    <p className="rounded-2xl bg-muted px-4 py-3 text-[0.9375rem] break-words whitespace-pre-wrap">
      {parts.map((part, index) =>
        /^https?:\/\//u.test(part) ? (
          <a
            // Parts never move on their own
            key={index}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            className="font-[650] text-area-fg underline underline-offset-2"
          >
            {part}
            <span className="sr-only">{m.meals_opens_new_tab()}</span>
          </a>
        ) : (
          part
        ),
      )}
    </p>
  );
}

function MealForm({
  meal,
  meals,
  formRef,
  onSubmit,
  onCancel,
}: {
  meal: Meal;
  /** Every meal, so a name another one has is caught here */
  meals: readonly Meal[];
  formRef: RefObject<HTMLFormElement | null>;
  onSubmit: (input: MealInput) => void;
  /** Back to the meal without saving */
  onCancel: () => void;
}) {
  const ids = { name: useId(), ingredients: useId(), note: useId() };
  const [name, setName] = useState(meal.name);
  const [ingredients, setIngredients] = useState(meal.ingredients.join("\n"));
  const [note, setNote] = useState(meal.note ?? "");
  const errors = useFieldErrors<MealField>();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = { name, ingredients, note };
    const problem = mealInputProblem(input, { mealId: meal.id, meals });
    if (problem) {
      errors.show(problem, event.currentTarget.querySelector(`[name="${problem.field}"]`));
      return;
    }
    // Shows straight away; a failure shows as a notice (see meals.changes.ts)
    onSubmit(input);
  }

  return (
    <form
      ref={formRef}
      tabIndex={-1}
      noValidate
      onSubmit={submit}
      className="flex flex-col gap-6 outline-none"
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor={ids.name}>{m.meals_meal_label()}</Label>
        <Input
          id={ids.name}
          name="name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            errors.clear();
          }}
          maxLength={60}
          autoComplete="off"
          {...errors.describe("name")}
          className="h-12 rounded-xl px-4 text-base md:text-base"
        />
        <FieldError error={errors.messageFor("name")} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={ids.ingredients}>{m.meals_ingredients_label()}</Label>
        <Textarea
          id={ids.ingredients}
          name="ingredients"
          placeholder={m.meals_ingredients_placeholder()}
          value={ingredients}
          onChange={(event) => {
            setIngredients(event.target.value);
            errors.clear();
          }}
          rows={6}
          {...errors.describe("ingredients")}
          className="resize-none rounded-xl px-4 py-3 text-base md:text-base"
        />
        <FieldError error={errors.messageFor("ingredients")} />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={ids.note}>{m.meals_note_label()}</Label>
        <Textarea
          id={ids.note}
          name="note"
          placeholder={m.meals_note_placeholder()}
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
            errors.clear();
          }}
          maxLength={500}
          rows={2}
          {...errors.describe("note")}
          className="resize-none rounded-xl px-4 py-3 text-base md:text-base"
        />
        <FieldError error={errors.messageFor("note")} />
      </div>
      <p className="-mt-3 text-[0.8125rem] text-muted-foreground">
        {m.meals_changes_every_day({ name: meal.name })}
      </p>
      <div className="flex gap-2">
        <Button type="button" variant="ghost" size="xl" className="flex-1" onClick={onCancel}>
          {m.common_cancel()}
        </Button>
        <Button type="submit" size="xl" className="flex-[2]">
          {m.meals_save_changes()}
        </Button>
      </div>
    </form>
  );
}
