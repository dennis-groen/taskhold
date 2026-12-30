export const TOPICS = [
  "shopping",
  "chores",
  "todos",
  "house-info",
  "meals",
  "away",
  "household",
] as const;

export type Topic = (typeof TOPICS)[number];
