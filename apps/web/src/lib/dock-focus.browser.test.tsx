import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { focusAcrossFold, focusAfterRowFolds } from "./dock-focus.ts";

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

/** A dock with focus on one part; says where folding or unfolding the field sends it */
async function foldingDock(field: ReactNode, focusOn: string) {
  const screen = await render(
    <div data-testid="dock">
      <div data-testid="field">{field}</div>
      <a href="/chores" data-status="active">
        Chores
      </a>
      <button type="button">Plus</button>
    </div>,
  );
  const part = (name: string) => dockIn(screen.getByText(name, { exact: true }).element());
  const test = (id: string) => dockIn(screen.getByTestId(id).element());
  part(focusOn).focus();
  return (folded: boolean) =>
    focusAcrossFold(test("dock"), test("field"), part("Plus"), folded)?.textContent ?? null;
}

describe("focus as the add field folds into the + and back", () => {
  it("goes to the + when the button it was on folds away", async () => {
    const jot = <button type="button">Add a chore</button>;
    expect((await foldingDock(jot, "Add a chore"))(true)).toBe("Plus");
  });

  it("goes back to the button the field is, when it unfolds", async () => {
    const jot = <button type="button">Add a chore</button>;
    expect((await foldingDock(jot, "Plus"))(false)).toBe("Add a chore");
  });

  it("goes to the page's tab rather than raise the keyboard for an input", async () => {
    expect((await foldingDock(<input aria-label="Add" />, "Plus"))(false)).toBe("Chores");
  });

  it("stays where it is when it was elsewhere", async () => {
    const unfold = await foldingDock(<button type="button">Add a chore</button>, "Chores");
    expect(unfold(true)).toBeNull();
    expect(unfold(false)).toBeNull();
  });
});
