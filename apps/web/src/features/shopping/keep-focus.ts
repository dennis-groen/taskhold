/** For buttons beside a field: pressed, they don't take its focus, so the keyboard stays up */
export function keepFocus(event: { preventDefault: () => void }) {
  event.preventDefault();
}
