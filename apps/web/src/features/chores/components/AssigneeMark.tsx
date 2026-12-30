import { UserAvatar } from "@/components/UserAvatar.tsx";
import { cn } from "cn";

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
