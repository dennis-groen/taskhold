import type { ReactNode } from "react";

import { Group } from "@/components/layout/Group.tsx";
import { SettingsPage } from "@/components/layout/SettingsPage.tsx";
import { UserAvatar } from "@/components/UserAvatar.tsx";

import { DeleteAccountButton, type HouseholdSummary } from "./DeleteAccountButton.tsx";
import { GoogleSignInButton } from "./GoogleSignInButton.tsx";
import { SignOutButton } from "./SignOutButton.tsx";
import { SignOutElsewhereButton } from "./SignOutElsewhereButton.tsx";

export function AccountPage({
  user,
  household,
  offline,
  demo,
}: {
  user: { id: string; name: string; email: string; image: string | null };
  household: HouseholdSummary | null;
  offline?: ReactNode;
  demo?: ReactNode;
}) {
  return (
    <SettingsPage title="Account">
      <div className="flex items-center gap-4 px-1 pt-2 pb-2">
        <UserAvatar
          name={user.name}
          image={user.image}
          size="lg"
          className="data-[size=lg]:size-13"
        />
        <div className="min-w-0 flex-1">
          <p className="text-xl leading-tight font-[780] break-words tracking-[-0.015em] [font-stretch:112%]">
            {user.name}
          </p>
          <p className="text-[0.9375rem] [overflow-wrap:anywhere] text-muted-foreground">
            {demo ? "Demo visitor" : user.email}
          </p>
          <p className="text-[0.8125rem] text-muted-foreground">
            {demo ? "No account: this demo is deleted after a day" : "Signed in with Google"}
          </p>
        </div>
      </div>

      {offline ??
        (demo ? (
          <>
            <p className="mt-6 px-1 text-[0.9375rem] text-pretty text-muted-foreground">
              Like it? Sign in with Google to start a household of your own. The demo stays behind.
            </p>
            <GoogleSignInButton callbackURL="/onboarding" className="mt-4" />
            <Group className="mt-10">{demo}</Group>
          </>
        ) : (
          <>
            <Group className="mt-4">
              <SignOutButton />
              <SignOutElsewhereButton />
            </Group>

            <Group className="mt-10">
              <DeleteAccountButton household={household} currentUserId={user.id} />
            </Group>
          </>
        ))}
    </SettingsPage>
  );
}
