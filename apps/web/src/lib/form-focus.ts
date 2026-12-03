// Where focus goes when a form opens in a sheet, the same everywhere (apps/web/DESIGN.md, Forms).
// A form for typing (adding something, renaming it): its first field, ready to type. A form for
// changing something on a phone: the form itself, since the keyboard would cover what you came to
// look at or change with a tap; nothing pops up until you tap a field. With a keyboard or mouse:
// the first field either way.
import type { MouseEvent } from "react";

/** How the form was opened: "touch", "mouse", "pen", "keyboard", or "" when unknown (Base UI's) */
type OpenedBy = string;

/** Something to type into or pick from that isn't hidden or switched off */
const FIELD =
  "input:not([type=hidden]):not(:disabled), textarea:not(:disabled), select:not(:disabled)";

/** Whether focus goes to the form itself rather than its first field */
export function focusesForm({ forTyping, openedBy }: { forTyping: boolean; openedBy: OpenedBy }) {
  return !forTyping && openedBy === "touch";
}

/**
 * The element to focus in a form that just opened, for a sheet's `initialFocus` or after a pencil
 * turns a sheet into a form. Needs tabIndex={-1} on the form.
 */
export function formFocusTarget(
  form: HTMLFormElement | null,
  how: { forTyping: boolean; openedBy: OpenedBy },
): HTMLElement | null {
  if (!form || focusesForm(how)) return form;
  return form.querySelector<HTMLElement>(FIELD) ?? form;
}

/** How a click came about, for a form that opens in place of what was tapped (a pencil) */
export function openedByOf(event: MouseEvent): OpenedBy {
  const native = event.nativeEvent;
  // A click from a keyboard press has no pointer type
  return "pointerType" in native && typeof native.pointerType === "string"
    ? native.pointerType || "keyboard"
    : "";
}
