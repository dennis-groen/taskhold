import { UserAvatar } from "@/components/UserAvatar.tsx";
import { firstName, sharedWith, type Housemate } from "@taskhold/core/lib/shared-with.ts";
import { cn } from "cn";

const MAX_FACES = 4;

export function SharedWithLine({
  otherMembers,
  onSlab = false,
  className,
}: {
  otherMembers: Housemate[];
  onSlab?: boolean;
  className?: string;
}) {
  const words = sharedWith(otherMembers.map((person) => firstName(person.name)));
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      {otherMembers.length > 0 && (
        <span aria-hidden className="flex p-0.5">
          {otherMembers.slice(0, MAX_FACES).map((person, index) => (
            <UserAvatar
              key={person.id}
              name={person.name}
              image={person.image}
              className={cn(
                "size-7 ring-2",
                onSlab ? "ring-area" : "ring-background",
                index > 0 && "-ml-1.5",
              )}
            />
          ))}
        </span>
      )}
      <span className={onSlab ? "sr-only" : undefined}>{words}</span>
    </span>
  );
}
