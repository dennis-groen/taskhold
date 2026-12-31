export const CHORE_NAME_LENGTH = 60;

export type MovingTodo = {
  name: string;
  notes: string | null;
  lastDoneOn: string | Temporal.PlainDate | null;
};

export type ChoreFromTodo = {
  name: string;
  notes: string | null;
  loses: { nameCut: boolean; notes: boolean; lastDone: boolean };
};

export function choreFromTodo(
  todo: MovingTodo,
  sharedNotes: string | undefined,
): ChoreFromTodo | "notes-changed" {
  if (sharedNotes !== undefined && sharedNotes !== todo.notes) return "notes-changed";
  const notes = sharedNotes ?? null;
  return {
    name: todo.name.slice(0, CHORE_NAME_LENGTH),
    notes,
    loses: {
      nameCut: todo.name.length > CHORE_NAME_LENGTH,
      notes: todo.notes !== null && notes === null,
      lastDone: todo.lastDoneOn !== null,
    },
  };
}
