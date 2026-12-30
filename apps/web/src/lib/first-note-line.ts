export function firstNoteLine(notes: string | null): string | undefined {
  return notes?.split("\n").find((line) => line.trim() !== "");
}
