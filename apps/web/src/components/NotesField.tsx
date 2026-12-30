import { Textarea } from "@/components/ui/textarea";

export function NotesField({
  value,
  placeholder,
  onChange,
}: {
  value: string;
  placeholder: string;
  onChange: (notes: string) => void;
}) {
  return (
    <Textarea
      aria-label="Notes"
      placeholder={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      maxLength={1000}
      rows={3}
      className="rounded-xl px-4 py-3 text-base md:text-base"
    />
  );
}
