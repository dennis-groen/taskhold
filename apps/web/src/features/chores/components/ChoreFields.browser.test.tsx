import { useState } from "react";
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import "@/styles/globals.css";

import { ChoreFields } from "./ChoreFields.tsx";
import { choreDraftOf } from "@taskhold/core/features/chores/chore-draft.ts";

const EVERY_OTHER = {
  assigneeId: null,
  repeat: { kind: "fixed", unit: "week", every: 2, days: [1, 3] },
  dueOn: "2026-12-28",
} as const;

function Fields({ notes = null }: { notes?: string | null }) {
  const [draft, setDraft] = useState(() =>
    choreDraftOf({
      ...EVERY_OTHER,
      notes,
      repeat: { ...EVERY_OTHER.repeat, days: [...EVERY_OTHER.repeat.days] },
    }),
  );
  return (
    <div className="p-5" data-testid="sheet">
      <ChoreFields
        value={draft}
        members={[{ id: "alex", name: "Alex Lee", image: null }]}
        viewerId="alex"
        today="2026-12-23"
        next="Next due"
        onChange={setDraft}
      />
    </div>
  );
}

describe("ChoreFields", () => {
  it("fits a 360px phone, with every tile readable and nothing past the sheet's edge", async () => {
    await page.viewport(360, 740);
    const screen = await render(<Fields />);
    const tiles = [
      screen.getByRole("button", { name: /Who/ }),
      screen.getByRole("button", { name: /Due/ }),
      screen.getByRole("button", { name: /Repeat/ }),
    ];
    for (const tile of tiles) {
      const value = tile.element().lastElementChild;
      expect(value?.scrollWidth, value?.textContent ?? "").toBe(value?.clientWidth);
    }

    await tiles[2]?.click();
    await expect.element(screen.getByRole("button", { name: "Monday" })).toBeVisible();

    for (const control of screen.getByTestId("sheet").element().querySelectorAll("button, input")) {
      const { right } = control.getBoundingClientRect();
      expect(right, control.getAttribute("aria-label") ?? "").toBeLessThanOrEqual(340);
    }
  });

  it("fits the longest monthly weekday on a 360px phone, weekday and all", async () => {
    await page.viewport(360, 740);
    const screen = await render(<Fields />);
    await screen.getByRole("button", { name: /Repeat/ }).click();
    await screen.getByRole("button", { name: "Monthly", exact: true }).click();
    await screen.getByRole("button", { name: "On a weekday" }).click();
    await screen.getByRole("combobox", { name: "Weekday" }).selectOptions("Wednesday");
    await screen.getByRole("textbox", { name: "Every how many months" }).fill("12");

    await expect
      .element(screen.getByRole("button", { name: /Every 12 months, .+ Wed/ }))
      .toBeVisible();
    for (const control of screen
      .getByTestId("sheet")
      .element()
      .querySelectorAll("button, select")) {
      expect(control.getBoundingClientRect().right).toBeLessThanOrEqual(340);
    }
  });

  it("keeps the Notes tile one line high, however long the notes are", async () => {
    await page.viewport(360, 740);
    const screen = await render(
      <Fields notes={`${"Rinse the filter. ".repeat(40)}\nThen dry it.`} />,
    );
    const height = (name: RegExp) =>
      screen.getByRole("button", { name }).element().getBoundingClientRect().height;
    expect(height(/^Notes/)).toBeLessThan(60);

    await screen.getByRole("button", { name: /^Notes/ }).click();
    await screen.getByRole("textbox", { name: "Notes" }).fill("Rinse it");
    await expect.element(screen.getByRole("button", { name: "Notes Rinse it" })).toBeVisible();
  });

  it("gives focus back to the Due tile once a day is picked", async () => {
    const screen = await render(<Fields />);
    const due = screen.getByRole("button", { name: /Due/ });
    await due.click();
    await screen.getByRole("group", { name: "Next due" }).getByRole("button").first().click();
    await expect.element(due).toHaveFocus();
  });

  it("keeps focus on the stepper's button at its limit, which does nothing there", async () => {
    const screen = await render(<Fields />);
    await screen.getByRole("button", { name: /Repeat/ }).click();
    await screen.getByRole("button", { name: "Every…", exact: true }).click();
    const every = screen.getByRole("textbox", { name: /Every how many/ });
    const unit = every.element().getAttribute("aria-label")?.split(" ").at(-1) ?? "";
    await every.fill("2");
    const fewer = screen.getByRole("button", { name: `Fewer ${unit}` });
    await fewer.click();
    await expect.element(every).toHaveValue("1");
    await expect.element(fewer).toHaveFocus();
    await fewer.click({ force: true });
    await expect.element(every).toHaveValue("1");
  });

  it("takes a typed number of weeks, and goes back to the last good one when it's left empty", async () => {
    const screen = await render(<Fields />);
    await screen.getByRole("button", { name: /Repeat/ }).click();
    const weeks = screen.getByRole("textbox", { name: "Every how many weeks" });
    await expect.element(weeks).toHaveValue("2");
    await weeks.fill("3");
    await expect.element(screen.getByRole("button", { name: /Every 3 weeks on/ })).toBeVisible();
    await weeks.fill("");
    await userEvent.tab();
    await expect.element(weeks).toHaveValue("3");
  });
});
