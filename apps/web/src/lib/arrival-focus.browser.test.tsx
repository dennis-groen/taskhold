import { expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { focusPageTitle } from "./arrival-focus.ts";

it("moves focus to the new page's title when the link tapped went away with the old page", async () => {
  const screen = await render(
    <main>
      <a href="/lists/1">Groceries</a>
    </main>,
  );
  const link = screen.getByRole("link").element();
  if (link instanceof HTMLElement) link.focus();
  await screen.rerender(
    <main>
      <h1>Groceries</h1>
    </main>,
  );
  focusPageTitle(document);
  await expect.element(screen.getByRole("heading")).toHaveFocus();
});

it("leaves focus on a tab that's still there", async () => {
  const screen = await render(
    <>
      <a href="/chores">Chores</a>
      <main>
        <h1>Chores</h1>
      </main>
    </>,
  );
  const tab = screen.getByRole("link").element();
  if (tab instanceof HTMLElement) tab.focus();
  focusPageTitle(document);
  await expect.element(screen.getByRole("link")).toHaveFocus();
});
