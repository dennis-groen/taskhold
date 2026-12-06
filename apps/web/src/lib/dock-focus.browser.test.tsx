import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { focusAfterRowFolds } from "./dock-focus.ts";

function dockIn(element: Element): HTMLElement {
  if (!(element instanceof HTMLElement)) throw new Error("Expected an element");
  return element;
}

describe("focus after the connection row folds away", () => {
  it("goes to the add field when it's there", async () => {
    const screen = await render(
      <div data-testid="dock">
        <input aria-label="Add" />
        <a href="/chores" data-status="active">
          Chores
        </a>
      </div>,
    );
    const target = focusAfterRowFolds(dockIn(screen.getByTestId("dock").element()));
    target?.focus();
    expect(document.activeElement).toBe(screen.getByLabelText("Add").element());
  });

  it("goes to the page's tab when the add field is folded away", async () => {
    const screen = await render(
      <div data-testid="dock">
        <div inert>
          <input aria-label="Add" />
        </div>
        <a href="/lists">Shopping</a>
        <a href="/chores" data-status="active">
          Chores
        </a>
      </div>,
    );
    const target = focusAfterRowFolds(dockIn(screen.getByTestId("dock").element()));
    target?.focus();
    expect(document.activeElement).toBe(screen.getByText("Chores").element());
  });

  it("goes to the page's tab on Household, which has no add field", async () => {
    const screen = await render(
      <div data-testid="dock">
        <a href="/household" aria-current="page">
          Household
        </a>
      </div>,
    );
    expect(focusAfterRowFolds(dockIn(screen.getByTestId("dock").element()))).toBe(
      screen.getByText("Household").element(),
    );
  });
});
