import { expect, it } from "vitest";

import { ticked, type TodayTask } from "./today-board.ts";
import { todayPicture } from "./today-scene.ts";

const task = (id: string, kind: TodayTask["kind"], group: TodayTask["group"]): TodayTask => ({
  id,
  kind,
  group,
  name: id,
  dueOn: "2026-11-09",
  when: null,
  whose: "",
  yours: true,
  hasNotes: false,
  done: false,
  doneBy: null,
  nextDue: null,
});

it("hangs out four chores and three letters at most", () => {
  const many = ["1", "2", "3", "4", "5"];
  const picture = todayPicture([
    ...many.map((id) => task(`chore-${id}`, "chore", "today")),
    ...many.map((id) => task(`todo-${id}`, "todo", "today")),
  ]);
  expect([picture.washing.length, picture.post.length]).toEqual([4, 3]);
});

it("raises the flag for a late to-do until it's ticked, then lets the cat sleep", () => {
  const late = task("library", "todo", "overdue");
  expect(todayPicture([late])).toMatchObject({ flagUp: true, calm: false });
  expect(todayPicture([ticked(late)])).toMatchObject({ flagUp: false, calm: true });
  expect(todayPicture([task("bins", "chore", "overdue")]).flagUp).toBe(false);
});
