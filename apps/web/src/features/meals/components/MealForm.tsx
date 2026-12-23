import { useId, useState, type FormEvent, type RefObject } from "react";

import { FieldError } from "@/components/FieldError.tsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useFieldErrors } from "@/lib/use-field-errors.ts";

import { mealInputProblem, type MealField, type MealInput } from "../meal-input.ts";
import type { Meal } from "../meals.api.ts";

/** Changes a meal itself: its name, ingredients and note, for every day it's planned */
export function MealForm({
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
        <Label htmlFor={ids.name}>Meal</Label>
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
        <Label htmlFor={ids.ingredients}>Ingredients, one per line</Label>
        <Textarea
          id={ids.ingredients}
          name="ingredients"
          placeholder={"2 onions\n500 g minced beef\nLasagne sheets"}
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
        <Label htmlFor={ids.note}>Note or link</Label>
        <Textarea
          id={ids.note}
          name="note"
          placeholder="Grandma's recipe, or a link to one"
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
        Changes show on every day {meal.name} is planned.
      </p>
      <div className="flex gap-2">
        <Button type="button" variant="ghost" size="xl" className="flex-1" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="xl" className="flex-[2]">
          Save changes
        </Button>
      </div>
    </form>
  );
}
