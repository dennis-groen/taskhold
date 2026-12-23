import { useRef, useState } from "react";
import { flushSync } from "react-dom";

import {
  CalendarBlankIcon,
  ForkKnifeIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
  XIcon,
} from "@/components/icons.ts";
import {
  Sheet,
  SHEET_BODY,
  SHEET_ICON_BUTTON,
  SheetContent,
  SheetEyebrow,
} from "@/components/layout/Sheet.tsx";
import { MoreMenu } from "@/components/MoreMenu.tsx";
import { UserAvatar } from "@/components/UserAvatar.tsx";
import { Button } from "@/components/ui/button";
import { DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { shortDate } from "@/lib/dates.ts";
import { formFocusTarget, openedByOf } from "@/lib/form-focus.ts";
import { firstName } from "@/lib/shared-with.ts";
import { cn } from "cn";

import type { AlreadyOn } from "../already-on.ts";
import { rememberList } from "../last-list.ts";
import type { MealCommands } from "../meal-commands.ts";
import type { MealField } from "../meal-input.ts";
import type { Cook, Meal, PlannedMeal } from "../meals.api.ts";
import { MealForm } from "./MealForm.tsx";
import { MoveSheet } from "./MoveSheet.tsx";
import { SendFooter, type ShoppingList } from "./SendFooter.tsx";

/** The household's shopping lists, and putting lines on one of them (shopping's quick add rules) */
export type SendToList = {
  lists: ShoppingList[];
  send: (list: ShoppingList, lines: readonly string[]) => void;
  /** The list that has all of `lines` already, waiting or in the cart, if one does */
  alreadyOn: (lines: readonly string[]) => AlreadyOn | null;
};

/**
 * A planned lunch: its meal, who's cooking and the ingredients, with sending them to a list at the
 * foot. The pencil changes the meal itself, for every day it's planned; the ⋯ menu moves it to
 * another day of its week, clears the day or takes the meal out of Cook again.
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
    <Sheet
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
    </Sheet>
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
  const [moving, setMoving] = useState(false);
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
            <>
              <button
                ref={pencilRef}
                type="button"
                aria-label={`Change ${meal.name}`}
                onClick={(event) => startEditing(openedByOf(event))}
                className={SHEET_ICON_BUTTON}
              >
                <PencilSimpleIcon weight="bold" className="size-5" />
              </button>
              <MoreMenu
                label={`More for ${meal.name}`}
                className="rounded-full"
                items={[
                  {
                    group: "move",
                    label: "Move to another day",
                    icon: CalendarBlankIcon,
                    opensDialog: true,
                    onSelect: () => setMoving(true),
                  },
                  {
                    group: "danger",
                    label: `Clear ${dayName}`,
                    icon: XIcon,
                    onSelect: () => {
                      commands.clear(planned.id);
                      onClose();
                    },
                  },
                  ...(meal.forgotten
                    ? []
                    : [
                        {
                          group: "danger" as const,
                          label: "Take out of Cook again",
                          icon: TrashIcon,
                          onSelect: () => {
                            commands.forget(meal.id);
                            onClose();
                          },
                        },
                      ]),
                ]}
              />
            </>
          )
        }
      >
        {editing
          ? "Change meal"
          : `Lunch · ${planned.day === today ? "Today" : shortDate(planned.day)}`}
      </SheetEyebrow>

      <div className={cn("min-h-0 flex-1 overflow-y-auto", SHEET_BODY, "pt-1")}>
        {editing ? (
          <>
            <DrawerTitle className="sr-only">Change {meal.name}</DrawerTitle>
            <DrawerDescription className="sr-only">
              Changes show on every day it's planned.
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
              {`Lunch on ${Temporal.PlainDate.from(planned.day).toLocaleString("en-GB", {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}`}
            </DrawerDescription>

            <Choices title="Who's cooking">
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="chip"
                  aria-pressed={planned.cook === null}
                  onClick={() => commands.setCook(planned.id, null)}
                >
                  Nobody yet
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
              <h3 className="mb-2 text-sm font-[750]">Ingredients</h3>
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
                    No ingredients yet. Add them to send them to a shopping list in one tap.
                  </p>
                  <Button
                    variant="soft"
                    size="xl"
                    className="mt-3 w-full"
                    onClick={(event) => startEditing(openedByOf(event), "ingredients")}
                  >
                    <PlusIcon aria-hidden weight="bold" />
                    Add ingredients
                  </Button>
                </>
              )}
              {meal.ingredients.length > 0 && sendToList.lists.length === 0 && (
                <p className="mt-2 text-[0.8125rem] text-muted-foreground">
                  Make a shopping list first to send these to it.
                </p>
              )}
            </section>

            {meal.note && (
              <section className="mt-6">
                <h3 className="mb-2 text-sm font-[750]">Note</h3>
                <Note text={meal.note} />
              </section>
            )}
          </>
        )}
      </div>

      {!editing && meal.ingredients.length > 0 && sendToList.lists.length > 0 && (
        <SendFooter
          lists={sendToList.lists}
          past={planned.day < today}
          already={sendToList.alreadyOn(meal.ingredients)}
          onSend={send}
        />
      )}
      <MoveSheet
        open={moving}
        onOpenChange={setMoving}
        planned={planned}
        mealName={meal.name}
        weekDays={weekDays}
        plannedOn={plannedOn}
        onMove={(day) => {
          commands.move(planned.id, day);
          onClose();
        }}
      />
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
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : (
          part
        ),
      )}
    </p>
  );
}
