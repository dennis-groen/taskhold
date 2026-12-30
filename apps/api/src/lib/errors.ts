export type ErrorKind =
  | "bad_request"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "too_many_requests"
  | "unavailable";

export type ApiErrorBody = { error: { code: string; message: string } };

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

export function shouldReportError(error: unknown): boolean {
  if (error instanceof AppError) return false;
  const status =
    typeof error === "object" && error !== null && "status" in error ? error.status : undefined;
  return !(typeof status === "number" && status >= 300 && status < 500);
}
