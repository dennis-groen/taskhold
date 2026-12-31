import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import type { Chore } from "@taskhold/core/features/chores/chores.api.ts";
import { choresQuery } from "@taskhold/core/features/chores/chores.queries.ts";
import { ChoreSheet } from "./ChoreSheet.tsx";
import "@/styles/globals.css";

const api = vi.hoisted(() => ({
  updateChore: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock("@taskhold/core/features/chores/chores.api.ts", () => ({
  ...api,
  fetchChores: vi.fn(() => new Promise(() => {})),
  fetchChore: vi.fn(() => new Promise(() => {})),
  completeChore: vi.fn(),
  skipChore: vi.fn(),
  undoCompletion: vi.fn(),
  createChore: vi.fn(),
  deleteChore: vi.fn(),
  clearDoneChores: vi.fn(),
}));

const me = { id: "me", name: "Alex Lee", image: null };
const filter: Chore = {
  id: "filter",
  name: "Clean the filter",
  notes: "Under the sink",
  repeat: null,
  dueOn: null,
  assignee: null,
  lastCompletion: null,
  done: false,
  held: false,
  heldFrom: null,
};

beforeEach(() => {
  api.updateChore.mockReset().mockResolvedValue(filter);
});

describe("changing a chore", () => {
  it("leaves alone the notes a housemate changed while the form was open", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(choresQuery().queryKey, [filter]);
    const sheet = (chore: Chore) => (
      <QueryClientProvider client={queryClient}>
        <ChoreSheet
          chore={chore}
          members={[me]}
          viewer={me}
          today="2026-12-30"
          onComplete={() => {}}
          onUndo={() => {}}
          onClose={() => {}}
        />
      </QueryClientProvider>
    );
    const screen = await render(sheet(filter));
    await screen.getByRole("button", { name: "Change Clean the filter" }).click();
    await screen.getByRole("textbox", { name: "Chore" }).fill("Clean the hood filter");

    const changed = { ...filter, notes: "Use the soft brush" };
    queryClient.setQueryData(choresQuery().queryKey, [changed]);
    await screen.rerender(sheet(changed));
    await screen.getByRole("button", { name: "Save changes" }).click();

    await vi.waitFor(() => expect(api.updateChore).toHaveBeenCalledOnce());
    expect(api.updateChore).toHaveBeenCalledWith("filter", { name: "Clean the hood filter" });
  });
});
