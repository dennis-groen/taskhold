import type { MouseEvent } from "react";

type OpenedBy = string;

const FIELD =
  "input:not([type=hidden]):not(:disabled), textarea:not(:disabled), select:not(:disabled)";

export function focusesForm({ forTyping, openedBy }: { forTyping: boolean; openedBy: OpenedBy }) {
  return !forTyping && openedBy === "touch";
}

export function formFocusTarget(
  form: HTMLFormElement | null,
  how: { forTyping: boolean; openedBy: OpenedBy },
): HTMLElement | null {
  if (!form || focusesForm(how)) return form;
  return form.querySelector<HTMLElement>(FIELD) ?? form;
}

export function openedHow<How extends OpenedBy>(openedBy: How): How | "touch" {
  const finger = openedBy === "" && window.matchMedia("(pointer: coarse)").matches;
  return finger ? "touch" : openedBy;
}

export function openedByOf(event: MouseEvent): OpenedBy {
  const native = event.nativeEvent;
  return "pointerType" in native && typeof native.pointerType === "string"
    ? native.pointerType || "keyboard"
    : "";
}
