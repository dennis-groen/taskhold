import { afterEach, beforeEach, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import "@/styles/globals.css";

// What the stylesheet keeps clear of the bars fixed over a page. The bars stand in for
// HouseholdShell's, marked with the same attributes. Placed with inline styles: the stylesheet leaves
// out classes only tests use.
beforeEach(() => page.viewport(1280, 800));
afterEach(() => page.viewport(414, 896));

function boxOf(testId: string): DOMRect {
  return page.getByTestId(testId).element().getBoundingClientRect();
}

it("puts a toast above the add bar on wide screens, centred on the page column", async () => {
  await render(
    <>
      <nav data-rail />
      <div
        data-add-bar
        data-testid="bar"
        style={{ position: "fixed", inset: "auto 0 0 16rem", height: 104 }}
      />
      <div
        data-sonner-toaster
        data-y-position="bottom"
        data-testid="toast"
        style={{
          position: "fixed",
          bottom: "var(--toast-bottom)",
          left: "50%",
          translate: "-50%",
          width: "var(--toast-width)",
          height: 56,
        }}
      />
    </>,
  );
  const [toast, bar] = [boxOf("toast"), boxOf("bar")];
  expect(toast.bottom).toBeLessThan(bar.top);
  expect(toast.x + toast.width / 2).toBe(bar.x + bar.width / 2);
});

it.each([
  { width: 1280, height: 104, bar: { "data-add-bar": true } },
  { width: 390, height: 134, bar: { "data-bottom-nav": true } },
])("tabbing down a page keeps the focused row above the bar, $width wide", async (screen) => {
  await page.viewport(screen.width, 800);
  await render(
    <>
      {Array.from({ length: 40 }, (_, row) => (
        <button key={row} type="button" style={{ display: "block", height: 48 }}>
          Row {row}
        </button>
      ))}
      <div
        {...screen.bar}
        data-testid="bar"
        style={{ position: "fixed", inset: "auto 0 0", height: screen.height }}
      />
    </>,
  );
  const top = boxOf("bar").top;
  for (let row = 0; row < 30; row++) {
    await userEvent.keyboard("{Tab}");
    expect(document.activeElement?.getBoundingClientRect().bottom).toBeLessThanOrEqual(top);
  }
});

it("puts a phone's toast on the add field, clear of the rows above the dock", async () => {
  await page.viewport(360, 640);
  await render(
    <>
      <div data-add-bar style={{ display: "none" }} />
      <div
        data-bottom-nav
        data-testid="dock"
        style={{ position: "fixed", inset: "auto 8px 12px", height: 122, padding: 6 }}
      >
        <div data-add-field style={{ height: 52 }}>
          <button type="button">Add a chore</button>
        </div>
      </div>
      <div
        data-testid="toast"
        style={{ position: "fixed", bottom: "var(--toast-bottom)", height: 56 }}
      />
    </>,
  );
  expect(boxOf("toast").top).toBeGreaterThanOrEqual(boxOf("dock").top);
  // Reached with the keyboard, the field isn't covered
  await userEvent.keyboard("{Tab}");
  expect(document.activeElement?.textContent).toBe("Add a chore");
  expect(boxOf("toast").bottom).toBeLessThanOrEqual(boxOf("dock").top);
});
