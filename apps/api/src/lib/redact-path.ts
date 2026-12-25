// Takes secrets out of request paths before they're logged or sent to Sentry. Imports nothing, since
// instrument.ts loads it before Sentry has started.

// Invite codes are join credentials
const SECRETS_IN_PATHS: [RegExp, string][] = [[/(\/invites\/)[^/?#\s]+/g, "$1[redacted]"]];

/** `text` (a path, a URL or a span's name) without the secrets a path can carry */
export function redactPath(text: string): string {
  return SECRETS_IN_PATHS.reduce(
    (redacted, [pattern, replacement]) => redacted.replace(pattern, replacement),
    text,
  );
}
