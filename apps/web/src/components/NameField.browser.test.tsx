import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import "@/styles/globals.css";

import { NameField } from "./NameField.tsx";

const LONG = "Scrub the bathroom tiles and the shower screen before Sunday";

function Form({ big, onSubmit }: { big: boolean; onSubmit: (name: string) => void }) {
  const [name, setName] = useState("");
  return (
    <form
      style={{ width: 320 }}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(name);
      }}
    >
      <NameField big={big} aria-label="Chore" value={name} onChange={setName} />
    </form>
  );
}

describe.each([true, false])("NameField (big: %s)", (big) => {
  it("grows so all of a long name shows, and Enter submits it on one line", async () => {
    const onSubmit = vi.fn();
    const screen = await render(<Form big={big} onSubmit={onSubmit} />);
    const field = screen.getByLabelText("Chore");
    const oneLine = field.element().clientHeight;

    await field.fill(LONG);
    expect(field.element().clientHeight).toBeGreaterThan(oneLine);
    expect(field.element().scrollHeight).toBeLessThanOrEqual(field.element().clientHeight);

    await userEvent.keyboard("{Enter}");
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith(LONG);
    await expect.element(field).toHaveValue(LONG);
  });

  it("turns pasted line breaks into spaces", async () => {
    const screen = await render(<Form big={big} onSubmit={vi.fn()} />);
    await screen.getByLabelText("Chore").fill("Clean the oven\r\n\n  and the hob");
    await expect.element(screen.getByLabelText("Chore")).toHaveValue("Clean the oven and the hob");
  });

  it("says so when a name is as long as it can be", async () => {
    const screen = await render(
      <NameField big={big} aria-label="Chore" value={LONG} maxLength={60} onChange={vi.fn()} />,
    );
    expect(LONG).toHaveLength(60);
    await expect.element(screen.getByText(/60 letters/)).toBeVisible();
  });
});
