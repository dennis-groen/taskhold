/** True when a Postgres unique constraint rejected the write (Drizzle wraps the pg error in `cause`) */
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

// Postgres: connection failures (class 08), shutting down or starting up, and no connections left
const OUTAGE_STATES = /^(?:08...|57P0[1-3]|53300)$/;
// Node: the socket to Postgres couldn't open, or broke
const SOCKET_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "EPIPE",
  "ETIMEDOUT",
  "EHOSTUNREACH",
  "ENOTFOUND",
  "EAI_AGAIN",
]);
// pg gives these no code
const PG_MESSAGES = /^(?:Connection terminated|timeout exceeded when trying to connect)/;

/**
 * True when a query failed because Postgres couldn't be reached or is restarting, so the same
 * request will work later. Looks through every `cause`: Drizzle wraps the error, and Better Auth
 * wraps that again.
 */
export function isDatabaseDown(err: unknown): boolean {
  // Bounded, in case a cause leads back to itself
  let current = err;
  for (let depth = 0; depth < 5 && current instanceof Error; depth++) {
    const code = "code" in current && typeof current.code === "string" ? current.code : "";
    if (OUTAGE_STATES.test(code) || SOCKET_CODES.has(code)) return true;
    if (PG_MESSAGES.test(current.message)) return true;
    current = current.cause;
  }
  return false;
}
