import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { offerUndo } from "@taskhold/core/lib/feedback.ts";

import { createUndoHold, useOnScreen } from "@taskhold/core/lib/undo-hold.ts";

vi.mock("@taskhold/core/lib/feedback.ts", () => ({ offerUndo: vi.fn() }));

const ROWS = [{ id: "bins" }, { id: "plants" }];
const hold = createUndoHold();

function Rows() {
  const rows = useOnScreen(hold, ROWS);
  return (
    <ul>
      {rows.map(({ id }) => (
        <li key={id}>{id}</li>
      ))}
    </ul>
  );
}

describe("useOnScreen", () => {
  it("takes a held row off the page at once, and brings it back on Undo", async () => {
    const queryClient = new QueryClient();
    const screen = await render(
      <QueryClientProvider client={queryClient}>
        <Rows />
      </QueryClientProvider>,
    );
    await expect.element(screen.getByText("bins")).toBeVisible();

    hold.hold(queryClient, ["bins"], { message: "Bins deleted" }, () => Promise.resolve());
    await expect.element(screen.getByText("bins")).not.toBeInTheDocument();
    await expect.element(screen.getByText("plants")).toBeVisible();

    vi.mocked(offerUndo).mock.lastCall?.[1]();
    await expect.element(screen.getByText("bins")).toBeVisible();
  });
});
