import { cn } from "cn";

export function FieldError({
  error,
  className,
}: {
  error: { id: string; message: string } | null;
  className?: string;
}) {
  if (!error) return null;
  return (
    <p id={error.id} role="alert" className={cn("text-sm text-destructive", className)}>
      {error.message}
    </p>
  );
}
