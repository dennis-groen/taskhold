import { useId, useState } from "react";

import { ForkKnifeIcon, PencilSimpleIcon, ShareNetworkIcon } from "@/components/icons.ts";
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
import { firstName } from "@/lib/shared-with.ts";
import { cn } from "cn";

import { lastListFirst, rememberList } from "../last-list.ts";
import type { MealCommands } from "../meal-commands.ts";
import type { Cook, Meal, PlannedMeal } from "../meals.api.ts";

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
}: {
  /** The planned meal to show; null keeps the sheet closed */
  planned: PlannedMeal | null;
  meal: Meal | undefined;
  weekDays: string[];
  today: string;
  members: Cook[];
  sendToList: SendToList;
  commands: Omit<MealCommands, "plan">;
  onClose: () => void;
}) {
  return (
    <Drawer
      open={planned !== null && meal !== undefined}
      onOpenChange={(open) => !open && rest.onClose()}
    >
      <SheetContent>
        {planned && meal && (
          // Fresh state for each planned meal
          <SheetBody key={planned.id} planned={planned} meal={meal} {...rest} />
        )}
      </SheetContent>
    </Drawer>
  );
}

function SheetBody({
  planned,
  meal,
  weekDays,
  today,
  members,
  sendToList,
  commands,
  onClose,
}: {
  planned: PlannedMeal;
  meal: Meal;
  weekDays: string[];
  today: string;
  members: Cook[];
  sendToList: SendToList;
  commands: Omit<MealCommands, "plan">;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [choosingList, setChoosingList] = useState(false);
  const day = Temporal.PlainDate.from(planned.day);
  const dayName = day.toLocaleString("en", { weekday: "long" });

  function send(list: ShoppingList) {
    rememberList(list.id);
    sendToList.send(list, meal.ingredients);
    onClose();
  }

  return (
    <>
      <SheetEyebrow
        icon={ForkKnifeIcon}
        actions={
          !editing && (
            <button
              type="button"
              aria-label={`Change ${meal.name}`}
              onClick={() => setEditing(true)}
              className={SHEET_ICON_BUTTON}
            >
              <PencilSimpleIcon weight="bold" className="size-5" />
            </button>
          )
        }
      >
        {editing ? "Change meal" : `${dayName}'s lunch${planned.day < today ? " · past" : ""}`}
      </SheetEyebrow>

      <div className={cn("overflow-y-auto", SHEET_BODY, "pt-1")}>
        {editing ? (
          <>
            <DrawerTitle className="sr-only">Change {meal.name}</DrawerTitle>
            <DrawerDescription className="sr-only">
              Changes show on every day it's planned.
            </DrawerDescription>
            <MealForm
              meal={meal}
              onSubmit={(input) => {
                commands.edit(meal.id, input);
                setEditing(false);
              }}
            />
          </>
        ) : (
          <>
            <DrawerTitle className="text-[2rem] leading-[1.05] break-words">
              {meal.name}
            </DrawerTitle>
            <DrawerDescription className="mt-2 text-sm text-muted-foreground">
              {day.toLocaleString("en", { weekday: "long", day: "numeric", month: "long" })}
            </DrawerDescription>

            <Section title="Who's cooking">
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
            </Section>

            <Section title="Ingredients">
              {meal.ingredients.length > 0 ? (
                <ul className="rounded-2xl bg-muted px-4 py-3 text-[0.9375rem]">
                  {meal.ingredients.map((line, index) => (
                    // Lines can repeat, and never move on their own
                    <li key={`${index}-${line}`}>{line}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-[0.9375rem] text-muted-foreground">
                  None yet. Add them with the pencil, one per line, to send them to a list.
                </p>
              )}
              {meal.ingredients.length > 0 && sendToList.lists.length > 0 && !choosingList && (
                <Button
                  size="xl"
                  className="mt-3 w-full rounded-2xl"
                  onClick={() => {
                    const [only] = sendToList.lists;
                    if (sendToList.lists.length === 1 && only) send(only);
                    else setChoosingList(true);
                  }}
                >
                  <ShareNetworkIcon aria-hidden weight="bold" className="size-5" />
                  Send to list
                </Button>
              )}
              {choosingList && (
                <fieldset className="mt-3 flex flex-wrap gap-2">
                  <legend className="sr-only">Send to which list</legend>
                  {lastListFirst(sendToList.lists).map((list) => (
                    <Button key={list.id} variant="chip" onClick={() => send(list)}>
                      {list.name}
                    </Button>
                  ))}
                </fieldset>
              )}
              {meal.ingredients.length > 0 && sendToList.lists.length === 0 && (
                <p className="mt-2 text-[0.8125rem] text-muted-foreground">
                  Make a shopping list first to send these to it.
                </p>
              )}
            </Section>

            {meal.note && (
              <Section title="Note">
                <Note text={meal.note} />
              </Section>
            )}

            <Section title="Move to">
              <div className="grid grid-cols-7 gap-1">
                {weekDays.map((date) => (
                  <Button
                    key={date}
                    variant="chip"
                    aria-pressed={date === planned.day}
                    aria-label={Temporal.PlainDate.from(date).toLocaleString("en", {
                      weekday: "long",
                    })}
                    onClick={() => {
                      commands.move(planned.id, date);
                      onClose();
                    }}
                    className="px-0"
                  >
                    {Temporal.PlainDate.from(date).toLocaleString("en", { weekday: "narrow" })}
                  </Button>
                ))}
              </div>
            </Section>

            <Button
              variant="ghost"
              size="xl"
              className="mt-6 w-full rounded-2xl"
              onClick={() => {
                commands.clear(planned.id);
                onClose();
              }}
            >
              Take off {dayName}
            </Button>
            {!meal.forgotten && (
              <Button
                variant="destructive-ghost"
                size="xl"
                className="mt-1 w-full rounded-2xl"
                onClick={() => {
                  commands.forget(meal.id);
                  onClose();
                }}
              >
                Forget {meal.name} in Cook again
              </Button>
            )}
          </>
        )}
      </div>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-5">
      <h3 className="mb-2 text-sm font-[750]">{title}</h3>
      {children}
    </section>
  );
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
  onSubmit,
}: {
  meal: Meal;
  onSubmit: (input: { name: string; ingredients: string; note: string }) => void;
}) {
  const ids = { name: useId(), ingredients: useId(), note: useId() };
  const [name, setName] = useState(meal.name);
  const [ingredients, setIngredients] = useState(meal.ingredients.join("\n"));
  const [note, setNote] = useState(meal.note ?? "");

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({ name, ingredients, note });
      }}
      className="flex flex-col gap-6"
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor={ids.name}>Meal</Label>
        <Input
          id={ids.name}
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={60}
          autoComplete="off"
          className="h-12 rounded-xl px-4 text-base md:text-base"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={ids.ingredients}>Ingredients, one per line</Label>
        <Textarea
          id={ids.ingredients}
          placeholder={"2 onions\n500 g minced beef\nLasagne sheets"}
          value={ingredients}
          onChange={(event) => setIngredients(event.target.value)}
          rows={6}
          className="rounded-xl px-4 py-3 text-base md:text-base"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={ids.note}>Note or link</Label>
        <Textarea
          id={ids.note}
          placeholder="Grandma's recipe, or a link to one"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={500}
          rows={2}
          className="rounded-xl px-4 py-3 text-base md:text-base"
        />
      </div>
      <p className="-mt-3 text-[0.8125rem] text-muted-foreground">
        Changes show on every day {meal.name} is planned.
      </p>
      <Button type="submit" size="xl">
        Save changes
      </Button>
    </form>
  );
}
