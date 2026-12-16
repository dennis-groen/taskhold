/** What went wrong, in terms the HTTP layer can turn into a status code */
export type ErrorKind =
  | "bad_request"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "too_many_requests"
  | "unavailable";

/** Body of every error response */
export type ApiErrorBody = { error: { code: string; message: string } };

/**
 * A failure the client can act on. Services throw these without knowing about HTTP;
 * `code` is stable for clients to branch on, `message` is written for people.
 */
export class AppError extends Error {
  readonly kind: ErrorKind;
  readonly code: string;

  constructor(kind: ErrorKind, code: string, message: string) {
    super(message);
    this.name = "AppError";
    this.kind = kind;
    this.code = code;
  }
}

/**
 * Whether error monitoring should report a thrown value. An `AppError` is an answer the client
 * can act on (signed out, not found, reminders not set up), never a bug; anything else is
 * reported unless it carries a 3xx or 4xx `status`, as Hono's `HTTPException` does.
 */
export function shouldReportError(error: unknown): boolean {
  if (error instanceof AppError) return false;
  const status =
    typeof error === "object" && error !== null && "status" in error ? error.status : undefined;
  return !(typeof status === "number" && status >= 300 && status < 500);
}
