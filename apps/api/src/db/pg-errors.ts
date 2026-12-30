export function isUniqueViolation(err: unknown, constraint: string): boolean {
  const pgError: unknown = err instanceof Error && err.cause ? err.cause : err;
  return (
    typeof pgError === "object" &&
    pgError !== null &&
    "code" in pgError &&
    pgError.code === "23505" &&
    "constraint" in pgError &&
    pgError.constraint === constraint
  );
}

const CONNECTION_LOST_SHUTTING_DOWN_OR_FULL = /^(?:08...|57P0[1-3]|53300)$/;

const SOCKET_FAILED = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "EPIPE",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENOTFOUND",
  "EAI_AGAIN",
]);

const POOL_SAYS_DOWN = /^(?:Connection terminated|timeout exceeded when trying to connect)/;

const DEEPEST_CAUSE = 5;

export function isDatabaseDown(err: unknown): boolean {
  let current = err;
  for (let depth = 0; depth < DEEPEST_CAUSE && current instanceof Error; depth++) {
    const code = "code" in current && typeof current.code === "string" ? current.code : "";
    if (CONNECTION_LOST_SHUTTING_DOWN_OR_FULL.test(code) || SOCKET_FAILED.has(code)) return true;
    if (POOL_SAYS_DOWN.test(current.message)) return true;
    current = current.cause;
  }
  return false;
}
