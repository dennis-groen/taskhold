import { getRouteApi } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { PasswordIcon, UserPlusIcon } from "@/components/icons.ts";
import { AreaHeader, Count } from "@/components/layout/AreaHeader.tsx";
import { Group, GroupHeading } from "@/components/layout/Group.tsx";
import { TwoColumns } from "@/components/layout/TwoColumns.tsx";
import { OfflineNote } from "@/components/layout/OfflineNote.tsx";
import { SettingLink } from "@/components/layout/SettingRow.tsx";

import { HouseholdMembers } from "./HouseholdMembers.tsx";
import { LeaveHouseholdButton } from "./LeaveHouseholdButton.tsx";
import { RemoveMemberButton } from "./RemoveMemberButton.tsx";
import { ShareInviteRow } from "./ShareInviteRow.tsx";
import { StreetScene } from "./StreetScene.tsx";
import type { OpenHousehold } from "@taskhold/core/features/households/household-check.ts";

const householdRoute = getRouteApi("/_household");

export function HouseholdOverviewPage({
  houseInfo,
  settings,
  endDemo,
}: {
  houseInfo?: ReactNode;
  settings?: ReactNode;
  endDemo?: ReactNode;
}) {
  "use no memo";
  const household = householdRoute.useLoaderData();
  const { user } = householdRoute.useRouteContext();

  return (
    <>
      <AreaHeader
        title={household.name}
        meta={
          <Count value={household.members.length}>
            {household.members.length === 1 ? "person" : "people"}
          </Count>
        }
        scene={<StreetScene people={household.members} />}
      />

      <TwoColumns
        main={
          <>
            <GroupHeading>People</GroupHeading>
            <People household={household} currentUserId={user.id} canInvite={!endDemo} />
            {houseInfo && <Group className="mt-3">{houseInfo}</Group>}
          </>
        }
        side={
          <>
            {settings && (
              <>
                <GroupHeading>Settings</GroupHeading>
                <Group>{settings}</Group>
              </>
            )}
            {household.whole && (
              <Group className="mt-10">
                {endDemo ?? (
                  <LeaveHouseholdButton household={household.whole} currentUserId={user.id} />
                )}
              </Group>
            )}
          </>
        }
      />
    </>
  );
}

function People({
  household,
  currentUserId,
  canInvite,
}: {
  household: OpenHousehold;
  currentUserId: string;
  canInvite: boolean;
}) {
  "use no memo";
  const owner = household.whole?.members.find((member) => member.role === "owner");
  const isOwner = owner?.id === currentUserId;
  return (
    <>
      <Group>
        <HouseholdMembers
          members={household.whole?.members ?? household.members}
          currentUserId={currentUserId}
          renderAction={(member) =>
            isOwner && member.id !== currentUserId ? (
              <RemoveMemberButton member={member} householdName={household.name} />
            ) : null
          }
        />
        {canInvite && !household.offline && <InviteRows household={household} />}
      </Group>
      {household.offline && (
        <OfflineNote className="mt-3">
          You're offline. Inviting and removing people wait until you're connected.
        </OfflineNote>
      )}
    </>
  );
}

function InviteRows({ household }: { household: OpenHousehold }) {
  "use no memo";
  if (household.members.length > 1) {
    return (
      <SettingLink
        to="/invite"
        icon={UserPlusIcon}
        tone="accent"
        title="Invite someone"
        sub="Share a link or code with people you live with"
      />
    );
  }
  return (
    <>
      {household.whole && <ShareInviteRow household={household.whole} />}
      <SettingLink
        to="/invite"
        icon={PasswordIcon}
        title="Show the invite code"
        sub="To read out or type in"
      />
    </>
  );
}
