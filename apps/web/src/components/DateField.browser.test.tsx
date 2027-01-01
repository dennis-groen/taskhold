import { useState } from "react";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";

import { DateField } from "./DateField.tsx";

function Due({ start }: { start: string | null }) {
  const [due, setDue] = useState(start);
  return (
    <>
      <label htmlFor="due">Due</label>
      <DateField id="due" value={due} today="2026-12-23" onChange={setDue} />
      <output>{due ?? "none"}</output>
    </>
  );
}

describe("DateField", () => {
  it("keeps the device's date input under its label, and writes the date the app's way", async () => {
    const screen = await render(<Due start={null} />);
    const input = screen.getByLabelText("Due");
    await expect.element(input).toHaveAttribute("type", "date");
    await expect.element(screen.getByText("Pick a day")).toBeVisible();

    await input.fill("2026-12-29");

    await expect.element(screen.getByText("Tue 29 Dec")).toBeInTheDocument();
    await expect.element(screen.getByRole("status")).toHaveTextContent("2026-12-29");
  });

  it("has no date again once it's cleared", async () => {
    const screen = await render(<Due start="2026-12-29" />);
    await screen.getByLabelText("Due").fill("");
    await expect.element(screen.getByRole("status")).toHaveTextContent("none");
    await expect.element(screen.getByText("Pick a day")).toBeInTheDocument();
  });

  it("can be typed key by key, and one that's required keeps its last date when it's emptied", async () => {
    const reported: (string | null)[] = [];
    function Repeating() {
      const [due, setDue] = useState<string | null>("2026-12-22");
      return (
        <>
          <DateField
            aria-label="Due"
            required
            value={due}
            today="2026-12-23"
            onChange={(date) => {
              reported.push(date);
              setDue(date);
            }}
          />
          <button type="button">Save</button>
        </>
      );
    }
    const screen = await render(<Repeating />);
    const input = screen.getByLabelText("Due");
    await userEvent.tab();
    const sameDayFirstOrMonthFirst = "02022027";
    await userEvent.keyboard(sameDayFirstOrMonthFirst);
    await expect.element(input).toHaveValue("2027-02-02");
    expect(reported.at(-1)).toBe("2027-02-02");
    expect(reported.every((date) => date !== null && date >= "2026")).toBe(true);

    await userEvent.keyboard("{Backspace}");
    await expect.element(input).toHaveValue("");
    await screen.getByRole("button", { name: "Save" }).click();
    await expect.element(input).toHaveValue("2027-02-02");
  });
});
