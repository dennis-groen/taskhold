import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

// Laid out as in the app: where a tap lands depends on it
import "@/styles/globals.css";

import type { Entry } from "../house-info.api.ts";
import { EntryCard } from "./EntryCard.tsx";

const wifi: Entry = {
  id: "wifi",
  kind: "wifi",
  title: "Fernhill",
  fields: { network: "Fernhill", password: "kettle-on", security: "WPA" },
  sensitive: true,
  lines: [
    { label: "Network", value: "Fernhill", sensitive: false },
    { label: "Password", value: "kettle-on", sensitive: true },
  ],
  updatedBy: null,
  updatedAt: "2026-11-01T10:00:00Z",
  createdAt: "2026-11-01T10:00:00Z",
};

async function card(entry: Entry) {
  const handlers = { onEdit: vi.fn(), onShowQr: vi.fn() };
  const screen = await render(
    <div className="w-[328px]">
      <EntryCard entry={entry} {...handlers} />
    </div>,
  );
  return { screen, ...handlers };
}

describe("EntryCard", () => {
  it("copies the network from its name, and shows the password only once asked", async () => {
    const copied = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    const { screen } = await card(wifi);
    await expect.element(screen.getByText("kettle-on")).not.toBeInTheDocument();

    // A tap on the title lands on its copy button, which reaches over it
    await screen.getByRole("heading", { name: "Fernhill" }).click({ force: true });
    expect(copied).toHaveBeenLastCalledWith("Fernhill");
    await expect.element(screen.getByText("Copied")).toBeInTheDocument();

    await screen.getByRole("button", { name: "Show Fernhill password" }).click();
    await expect.element(screen.getByText("kettle-on")).toBeVisible();
    await screen.getByRole("button", { name: "Hide Fernhill password" }).click();
    await expect.element(screen.getByText("kettle-on")).not.toBeInTheDocument();
  });

  it("shows a kind from a newer version as its plain lines, without a pencil", async () => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a kind this app doesn't know
    const bins = {
      ...wifi,
      kind: "bins",
      title: "Bin day",
      fields: {},
      lines: [{ label: "Day", value: "Tuesday", sensitive: false }],
    } as unknown as Entry;
    const { screen } = await card(bins);

    await expect.element(screen.getByText("Tuesday")).toBeVisible();
    await expect.element(screen.getByText("Update taskhold to edit this.")).toBeVisible();
    await expect.element(screen.getByRole("button", { name: /^Change/ })).not.toBeInTheDocument();
  });
});
