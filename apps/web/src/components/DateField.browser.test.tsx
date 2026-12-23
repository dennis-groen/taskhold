import { useState } from "react";
import { describe, expect, it } from "vitest";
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
});
