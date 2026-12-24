import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { useObjectUrl } from "./use-object-url.ts";

function Picture({ blob }: { blob: Blob | undefined }) {
  const url = useObjectUrl(blob);
  return url ? <img alt="It" src={url} /> : <p>No picture</p>;
}

const svg = (width: number) =>
  new Blob([`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="10"/>`], {
    type: "image/svg+xml",
  });

/** The picture's own width, which is 0 while its URL doesn't load */
function widthOf(element: Element): number {
  return element instanceof HTMLImageElement ? element.naturalWidth : 0;
}

describe("useObjectUrl", () => {
  it("gives a URL that loads, with effects run twice too", async () => {
    const screen = await render(
      <StrictMode>
        <Picture blob={svg(20)} />
      </StrictMode>,
    );
    await vi.waitFor(() =>
      expect(widthOf(screen.getByRole("img", { name: "It" }).element())).toBe(20),
    );
  });

  it("follows the blob, and has none without one", async () => {
    const screen = await render(<Picture blob={svg(20)} />);
    await screen.rerender(<Picture blob={svg(30)} />);
    await vi.waitFor(() =>
      expect(widthOf(screen.getByRole("img", { name: "It" }).element())).toBe(30),
    );
    await screen.rerender(<Picture blob={undefined} />);
    await expect.element(screen.getByText("No picture")).toBeVisible();
  });
});
