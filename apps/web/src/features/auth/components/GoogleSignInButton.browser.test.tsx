import { afterAll, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
// Better Auth's client takes the page's fetch as it loads, so it loads after the stub. Out here
// because loading it can take longer than a test may on a busy machine.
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
