import { useRef } from "react";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { useFieldErrors } from "./use-field-errors.ts";

function SampleForm() {
  const titleRef = useRef<HTMLInputElement>(null);
  const errors = useFieldErrors<"title" | "amount">();
  const titleError = errors.messageFor("title");
  const amountError = errors.messageFor("amount");

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        errors.show({ field: "title", message: "Give this item a name" }, titleRef.current);
      }}
    >
      <label htmlFor="title">Title</label>
      <input
        id="title"
        ref={titleRef}
        onChange={() => errors.clear()}
        {...errors.describe("title")}
      />
      {titleError && (
        <p id={titleError.id} role="alert">
          {titleError.message}
        </p>
      )}

      <label htmlFor="amount">Amount</label>
      <input id="amount" {...errors.describe("amount")} />
      {amountError && (
        <p id={amountError.id} role="alert">
          {amountError.message}
        </p>
      )}

      <button type="submit">Save</button>
    </form>
  );
}

describe("useFieldErrors", () => {
  it("moves focus to the invalid field, links aria-describedby, and clears on input", async () => {
    const screen = await render(<SampleForm />);
    const title = screen.getByLabelText("Title");
    const amount = screen.getByLabelText("Amount");

    await screen.getByRole("button", { name: "Save" }).click();

    await expect.element(title).toHaveFocus();
    await expect.element(title).toHaveAttribute("aria-invalid", "true");
    await expect.element(amount).not.toHaveAttribute("aria-invalid");

    const alert = screen.getByRole("alert");
    await expect.element(alert).toHaveTextContent("Give this item a name");
    const alertId = alert.element().id;
    expect(alertId).not.toBe("");
    await expect.element(title).toHaveAttribute("aria-describedby", alertId);

    await title.fill("Milk");

    await expect.element(title).not.toHaveAttribute("aria-invalid");
    await expect.element(title).not.toHaveAttribute("aria-describedby");
    await expect.element(screen.getByRole("alert")).not.toBeInTheDocument();
  });
});
