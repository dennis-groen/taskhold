import { cn } from "cn";

/**
 * What's wrong with the field above it, from useFieldErrors (lib/use-field-errors.ts). Read out as
 * it appears, and the field's description from then on. Renders nothing while the field is fine.
 */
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
