import { useState } from "react";
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import "@/styles/globals.css";

import { choreDraftOf } from "../repeat-and-due.ts";
import { ChoreFields } from "./ChoreFields.tsx";

const EVERY_OTHER = {
  assigneeId: null,
  repeat: { kind: "fixed", unit: "week", every: 2, days: [1, 3] },
  dueOn: "2026-12-28",
} as const;

function Fields() {
  const [draft, setDraft] = useState(() =>
    choreDraftOf({
      ...EVERY_OTHER,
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
