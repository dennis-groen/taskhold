export function NotesText({ children }: { children: string }) {
  return (
    <p className="mt-4 rounded-2xl bg-muted px-4 py-3 text-[0.9375rem] wrap-break-word whitespace-pre-wrap">
      {children}
    </p>
  );
}
