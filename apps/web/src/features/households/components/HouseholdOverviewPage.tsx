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
import type { OpenHousehold } from "../household-check.ts";

const householdRoute = getRouteApi("/_household");

/**
 * The Household tab: who's in it and a way to invite more, then one row per kind of setting (the
 * account last), each opening a page of its own, and Leave at the foot. A new setting is a new row
 * here, not a new block, so the page stays one calm screen.
 *
 * `houseInfo` is House info's row, right under People: what the household knows, before settings
 * about you. `settings` are those rows; the route passes both in, since other features own them. In the demo,
 * `endDemo` takes the place of Invite and Leave: its household can't be shared or left.
 */
export function HouseholdOverviewPage({
  houseInfo,
  settings,
  endDemo,
}: {
  houseInfo?: ReactNode;
  settings?: ReactNode;
  endDemo?: ReactNode;
}) {
  // Precached, and drawn a few times at most: memoising would only make it heavier. As in People.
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
            {" "}
            <GroupHeading>People</GroupHeading>
            <People household={household} currentUserId={user.id} canInvite={!endDemo} />
            {houseInfo && <Group className="mt-3">{houseInfo}</Group>}
          </>
        }
        side={
          <>
            {" "}
            {settings && (
              <>
                <GroupHeading>Settings</GroupHeading>
                <Group>{settings}</Group>
              </>
            )}
            {household.whole && (
              // Set apart from the rows above, so it's never tapped on the way to something else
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

/**
 * Opened from the device, the names are there at once; who owns it and what an owner can do follow
 * with the whole household, or once there's a connection
 */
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

/** The way to invite more. Someone on their own can send the link from here. */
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
