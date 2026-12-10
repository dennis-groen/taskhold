/**
 * A short buzz to confirm a tap without looking, where the phone can (Android; iOS Safari has no
 * Vibration API, and quietly does nothing).
 */
export function tapFeedback() {
  if ("vibrate" in navigator) navigator.vibrate(12);
}
