// Whether the on-screen keyboard is taking room from the page, so the dock can give up its tabs
// while you type (components/layout/Dock.tsx).

export type WindowSize = { width: number; height: number };

/** Browser toolbars come and go by less than this; keyboards take more */
const KEYBOARD_AT_LEAST = 150;

/** The tallest the window has been at this width: turning the phone starts afresh */
export function tallestSeen(tallest: WindowSize, now: WindowSize): WindowSize {
  return now.width === tallest.width && now.height <= tallest.height ? tallest : now;
}

/**
 * Judged by the page itself getting shorter, as Android's keyboard makes it
 * (interactive-widget=resizes-content). An iPhone lays its keyboard over the page and scrolls the
 * field into view, where taking the tabs away would slide the field back under the keyboard.
 */
export function keyboardTakesRoom(tallest: WindowSize, now: WindowSize): boolean {
  return now.width === tallest.width && tallest.height - now.height >= KEYBOARD_AT_LEAST;
}
