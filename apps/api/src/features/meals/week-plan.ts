type Day = string | Temporal.PlainDate;
export type PlannedOn = { id: string; mealId: string; day: Day };
export type MealOnFile = { id: string; name: string; forgotten: boolean };

export type MealPick<M extends MealOnFile = MealOnFile> =
  | { kind: "known"; meal: M; remember: boolean }
  | { kind: "new" };

export function pickMeal<M extends MealOnFile>(found: {
  byId: M | null | undefined;
  byName: M | null | undefined;
}): MealPick<M> {
  const meal = found.byId ?? found.byName;
  return meal ? { kind: "known", meal, remember: meal.forgotten } : { kind: "new" };
}

export type DayPlan =
  | { kind: "already" }
  | { kind: "taken"; by: PlannedOn }
  | { kind: "plan"; clears: PlannedOn | null };

export function planDay(
  plan: { id: string; replaces?: string | null | undefined },
  found: { sameId: PlannedOn | null | undefined; onDay: PlannedOn | null | undefined },
): DayPlan {
  if (found.sameId) return { kind: "already" };
  const onDay = found.onDay ?? null;
  if (onDay && plan.replaces !== undefined && onDay.id !== plan.replaces) {
    return { kind: "taken", by: onDay };
  }
  return { kind: "plan", clears: onDay };
}

export type DayMove<M extends PlannedOn = PlannedOn, P extends PlannedOn = PlannedOn> =
  | { kind: "unchanged" }
  | { kind: "move"; from: M["day"]; swapWith: P | null };

export function moveDay<M extends PlannedOn, P extends PlannedOn>(
  moving: M,
  to: Day,
  onDay: P | null | undefined,
): DayMove<M, P> {
  if (Temporal.PlainDate.from(moving.day).equals(Temporal.PlainDate.from(to))) {
    return { kind: "unchanged" };
  }
  return { kind: "move", from: moving.day, swapWith: onDay ?? null };
}
