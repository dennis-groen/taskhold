import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { Drawer, DrawerTitle } from "@/components/ui/drawer";
import { formFocusTarget } from "@/lib/form-focus.ts";

import { SheetContent } from "./Sheet.tsx";

/** A sheet opened by state, as the app's are, rather than by Base UI's own Trigger */
function ChangeSheet() {
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Change
      </button>
      <Drawer open={open} onOpenChange={setOpen}>
        <SheetContent
          initialFocus={(openedBy) =>
            formFocusTarget(formRef.current, { forTyping: false, openedBy })
          }
        >
          <DrawerTitle>Change it</DrawerTitle>
          <form ref={formRef} tabIndex={-1} aria-label="Change it">
            <input aria-label="Name" />
          </form>
        </SheetContent>
      </Drawer>
    </>
  );
}

/** Which kind of pointer the device mainly has is hardware, so it's the one thing stood in for */
function mainPointer(kind: "coarse" | "fine") {
  const real = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) =>
    query.includes("pointer:") ? real(query.includes(kind) ? "all" : "not all") : real(query),
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("a sheet for changing something", () => {
  it("opens on its form on a phone, so the keyboard stays down", async () => {
    mainPointer("coarse");
    const screen = await render(<ChangeSheet />);
    await screen.getByRole("button", { name: "Change" }).click();
    await expect.element(screen.getByRole("form", { name: "Change it" })).toHaveFocus();
  });

  it("opens on its first field with a mouse and keyboard", async () => {
    mainPointer("fine");
    const screen = await render(<ChangeSheet />);
    await screen.getByRole("button", { name: "Change" }).click();
    await expect.element(screen.getByRole("textbox", { name: "Name" })).toHaveFocus();
  });
});
