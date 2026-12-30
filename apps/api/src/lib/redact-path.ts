const SECRETS_IN_PATHS: [RegExp, string][] = [[/(\/invites\/)[^/?#\s]+/g, "$1[redacted]"]];

export function redactPath(text: string): string {
  return SECRETS_IN_PATHS.reduce(
    (redacted, [pattern, replacement]) => redacted.replace(pattern, replacement),
    text,
  );
}
