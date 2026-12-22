import { getRouteApi } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { UserPlusIcon } from "@/components/icons.ts";
import { AreaHeader, Count } from "@/components/layout/AreaHeader.tsx";
import { Group, GroupHeading } from "@/components/layout/Group.tsx";
import { OfflineNote } from "@/components/layout/OfflineNote.tsx";
import { SettingLink } from "@/components/layout/SettingRow.tsx";

import { HouseholdMembers } from "./HouseholdMembers.tsx";
import { LeaveHouseholdButton } from "./LeaveHouseholdButton.tsx";
import { RemoveMemberButton } from "./RemoveMemberButton.tsx";
import { StreetScene } from "./StreetScene.tsx";
import type { OpenHousehold } from "../household-check.ts";
import type { Household } from "../households.api.ts";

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

      <GroupHeading>People</GroupHeading>
      {household.whole ? (
        <People household={household.whole} currentUserId={user.id} canInvite={!endDemo} />
      ) : (
        // Opened from the device: the people with their roles follow in a moment, unless offline
        household.offline && <Offline household={household} />
      )}

      {houseInfo && <Group className="mt-3">{houseInfo}</Group>}

      {settings && (
        <>
          <GroupHeading>Settings</GroupHeading>
          <Group>{settings}</Group>
        </>
      )}

      {household.whole && (
        // Set apart from the rows above, so it's never tapped on the way to something else
        <Group className="mt-10">
          {endDemo ?? <LeaveHouseholdButton household={household.whole} currentUserId={user.id} />}
        </Group>
      )}
    </>
  );
}

function People({
  household,
  currentUserId,
  canInvite,
}: {
  household: Household;
  currentUserId: string;
  canInvite: boolean;
}) {
  const isOwner = household.members.some(
    (member) => member.id === currentUserId && member.role === "owner",
  );
  return (
    <Group>
      <HouseholdMembers
        members={household.members}
        currentUserId={currentUserId}
        renderAction={(member) =>
          isOwner && member.id !== currentUserId ? (
            <RemoveMemberButton member={member} householdName={household.name} />
          ) : null
        }
      />
      {canInvite && (
        <SettingLink
          to="/invite"
          icon={UserPlusIcon}
          tone="accent"
          title="Invite someone"
          sub={
            household.members.length === 1
              ? "It's just you so far. Share a code to get started."
              : "Share a code with people you live with"
          }
        />
      )}
    </Group>
  );
}

/** Roles and the invite code live on the server; settings and the account still work */
function Offline({ household }: { household: OpenHousehold }) {
  return (
    <OfflineNote className="mt-2">
      You're offline, so {household.name}'s people and invite code show once you're connected.
    </OfflineNote>
  );
}
