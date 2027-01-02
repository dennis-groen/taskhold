import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router";
import { useState } from "react";
import { expect, it, onTestFinished, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import "@/styles/globals.css";

import { todayTasks, type TodayTodo } from "@taskhold/core/features/today/today-board.ts";
import { TodayPage } from "./TodayPage.tsx";

const now = Temporal.Now.zonedDateTimeISO();
const today = now.toPlainDate().toString();
const yesterday = now.toPlainDate().subtract({ days: 1 }).toString();

const todo = (id: string, dueOn: string): TodayTodo => ({
  id,
  name: id,
  notes: null,
  dueOn,
  done: false,
  doneAt: null,
});

let undo = () => {};

function Household() {
  const [todos, setTodos] = useState([todo("Library books", yesterday), todo("Dentist", today)]);
  const mark = (id: string, done: boolean) =>
    setTodos((all) =>
      all.map((each) =>
        each.id === id ? { ...each, done, doneAt: done ? now.toInstant().toString() : null } : each,
      ),
    );
  return (
    <TodayPage
      today={today}
      viewerName="Alex"
      people={[{ id: "alex", name: "Alex", out: false }]}
      tasks={todayTasks({ chores: [], todos }, { viewerId: "alex", today, alone: true })}
      unsynced={new Set()}
      now={{ top: [], below: [] }}
      lists={[]}
      starters={[]}
      lunches={4}
      onTick={(id, onUndo) => {
        mark(id, true);
        undo = () => {
          onUndo();
          mark(id, false);
        };
        return true;
      }}
      onUntick={(id) => mark(id, false)}
      renderSheets={() => null}
    />
  );
}

async function openToday() {
  await page.viewport(390, 844);
  const router = createRouter({
    routeTree: createRootRoute({ component: Household }),
    history: createMemoryHistory(),
  });
  await render(<RouterProvider router={router} />);
}

const tick = (name: string) => page.getByRole("checkbox", { name: `Mark ${name} done` });
const FOLDED = { timeout: 6_000 };

it("folds a ticked row into Done today, and keeps the keyboard's place", async () => {
  await openToday();
  const overdue = page.getByRole("region", { name: "Overdue" });

  await tick("Library books").click();
  await expect
    .element(page.getByRole("status"))
    .toHaveTextContent("Library books done. 1 today left.");
  await expect.element(overdue).toBeInTheDocument();
  await expect.element(overdue, FOLDED).not.toBeInTheDocument();
  await expect.element(tick("Dentist")).toHaveFocus();

  await tick("Dentist").click();
  await expect.element(page.getByRole("status")).toHaveTextContent("Dentist done. All done.");
  const done = page.getByRole("button", { name: "Done today 2" });
  await expect.element(done, FOLDED).toHaveFocus();
});

it("takes a tick back from Done today", async () => {
  await openToday();
  await tick("Dentist").click();
  const done = page.getByRole("button", { name: "Done today 1" });
  await expect.element(done, FOLDED).toBeVisible();
  await done.click();
  await tick("Dentist").click();

  await expect.element(done).not.toBeInTheDocument();
  await expect
    .element(page.getByRole("region", { name: "Due today" }).getByRole("checkbox"))
    .not.toBeChecked();
});

it("keeps a ticked row in place while someone tabs on from it", async () => {
  await openToday();
  const overdue = page.getByRole("region", { name: "Overdue" });
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  onTestFinished(() => void vi.useRealTimers());

  await tick("Library books").click();
  vi.advanceTimersByTime(2_000);
  await userEvent.keyboard("{Tab}");
  vi.advanceTimersByTime(2_000);
  await expect.element(tick("Library books")).toBeChecked();
  await expect.element(overdue.getByRole("listitem")).toHaveAttribute("data-settling", "checked");

  vi.advanceTimersByTime(1_000);
  await expect.element(overdue).not.toBeInTheDocument();
});

it("stops saying something is done once its Undo takes it back", async () => {
  await openToday();
  await tick("Dentist").click();
  await expect.element(page.getByRole("status")).toHaveTextContent("Dentist done. 1 overdue left.");
  undo();
  await expect.element(page.getByRole("status")).toBeEmptyDOMElement();
  await expect.element(tick("Dentist")).not.toBeChecked();
});
