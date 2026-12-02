import { UserAvatar } from "@/components/UserAvatar.tsx";
import { cn } from "cn";

/**
 * Who a chore is for, or who did it: their photo, or a dashed ring for Anyone (or someone who has
 * left). `row` sits beside a chore or a history line; `tile` is the small icon on the Who tile.
 */
export function AssigneeMark({
  person,
  size = "row",
}: {
  person: { name: string; image: string | null } | null;
  size?: "row" | "tile";
}) {
  if (!person) {
    return (
      <span
        aria-hidden
        className={cn(
          "rounded-full border-[1.5px] border-dashed",
          size === "row" ? "size-7 shrink-0 border-line-strong" : "size-4 border-current",
        )}
      />
    );
  }
  return (
    <UserAvatar
      name={person.name}
      image={person.image}
      size="sm"
      className={size === "row" ? "data-[size=sm]:size-7" : "data-[size=sm]:size-4"}
    />
  );
}
