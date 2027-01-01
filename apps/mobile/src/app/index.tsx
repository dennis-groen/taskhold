import { SignOutButton } from "@/features/auth/components/SignOutButton.tsx";
import { ListsScreen } from "@/features/shopping/components/ListsScreen.tsx";
import { useHome } from "@/opening/home.ts";
import { endDemo } from "@taskhold/core/features/demo/demo.api.ts";
import { otherHousemates } from "@taskhold/core/lib/shared-with.ts";

export default function ListsRoute() {
  const { user, household, demoEndsAt, reopen } = useHome();
  return (
    <ListsScreen
      viewer={user}
      householdName={household.name}
      otherMembers={otherHousemates(household.members, user.id)}
    >
      <SignOutButton
        endDemo={demoEndsAt === null ? null : endDemo}
        onSignedOut={() => reopen({ wait: true, afresh: true })}
      />
    </ListsScreen>
  );
}
