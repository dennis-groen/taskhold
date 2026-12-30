import { afterAll, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
const { GoogleSignInButton } = await import("./GoogleSignInButton.tsx");

afterAll(() => vi.unstubAllGlobals());

it("says so and can be tapped again when the request never reaches the server", async () => {
  const screen = await render(<GoogleSignInButton callbackURL="/lists" />);
  const button = screen.getByRole("button", { name: "Continue with Google" });

  await button.click();

  await expect
    .element(screen.getByRole("alert"))
    .toHaveTextContent("Couldn't reach Google. Check your connection and try again.");
  await expect.element(button).toBeEnabled();
});
