import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { formFocusTarget } from "./form-focus.ts";

function asForm(element: Element): HTMLFormElement {
  if (!(element instanceof HTMLFormElement)) {
    throw new Error(`Expected HTMLFormElement, got ${element.tagName}`);
  }
  return element;
}

describe("formFocusTarget", () => {
  it("skips hidden and disabled inputs to pick the first editable field", async () => {
    const screen = await render(
      <form tabIndex={-1} data-testid="form">
        <input type="hidden" name="id" value="1" />
        <input type="text" name="locked" disabled />
        <input type="text" name="title" data-testid="title" />
        <textarea name="notes" />
      </form>,
    );

    const form = asForm(screen.getByTestId("form").element());
    const title = screen.getByTestId("title").element();

    expect(formFocusTarget(form, { forTyping: true, openedBy: "touch" })).toBe(title);
    expect(formFocusTarget(form, { forTyping: false, openedBy: "mouse" })).toBe(title);
  });

  it("picks the form itself when opened by touch for editing, so no keyboard pops up", async () => {
    const screen = await render(
      <form tabIndex={-1} data-testid="form">
        <input type="text" name="title" />
      </form>,
    );

    const form = asForm(screen.getByTestId("form").element());
    const target = formFocusTarget(form, { forTyping: false, openedBy: "touch" });

    expect(target).toBe(form);
    target?.focus();
    expect(document.activeElement).toBe(form);
  });

  it("falls back to the form when no editable field is enabled", async () => {
    const screen = await render(
      <form tabIndex={-1} data-testid="form">
        <input type="hidden" name="id" value="1" />
        <input type="text" name="locked" disabled />
        <button type="submit">Save</button>
      </form>,
    );

    const form = asForm(screen.getByTestId("form").element());

    expect(formFocusTarget(form, { forTyping: true, openedBy: "keyboard" })).toBe(form);
  });
});
