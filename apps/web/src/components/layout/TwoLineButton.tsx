import { Button } from "@/components/ui/button";

/** A sheet's second choice, with what it does under its name: "Skip this time", "Next due Fri 1 Jan" */
export function TwoLineButton({
  title,
  sub,
  onClick,
}: {
  title: string;
  sub: string;
  onClick: () => void;
}) {
  return (
    <Button
      variant="secondary"
      onClick={onClick}
      className="h-auto min-h-14 flex-col gap-0 rounded-2xl py-2"
    >
      <span className="text-[0.9375rem] font-[700]">{title}</span>
      <span className="text-xs font-medium text-muted-foreground">{sub}</span>
    </Button>
  );
}
