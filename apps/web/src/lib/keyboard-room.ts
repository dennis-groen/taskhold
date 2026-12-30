export type WindowSize = { width: number; height: number };

const KEYBOARD_AT_LEAST = 150;

export function tallestSeen(tallest: WindowSize, now: WindowSize): WindowSize {
  return now.width === tallest.width && now.height <= tallest.height ? tallest : now;
}

export function keyboardTakesRoom(tallest: WindowSize, now: WindowSize): boolean {
  return now.width === tallest.width && tallest.height - now.height >= KEYBOARD_AT_LEAST;
}
