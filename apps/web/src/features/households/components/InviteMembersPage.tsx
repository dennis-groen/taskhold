import { Link, getRouteApi } from "@tanstack/react-router";

import { BackLink } from "@/components/BackLink.tsx";
import { PageSkeleton } from "@/components/PageSkeleton.tsx";
import { ArrowRightIcon } from "@/components/icons.ts";
import { Group, GroupHeading } from "@/components/layout/Group.tsx";
import { PageHeading } from "@/components/layout/PageHeading.tsx";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "cn";

import { HouseholdMembers } from "./HouseholdMembers.tsx";
import { InviteCodeCard, STRONG } from "./InviteCodeCard.tsx";
import { NeedsConnection } from "./NeedsConnection.tsx";
import type { Household } from "../households.api.ts";

const householdRoute = getRouteApi("/_household");
const routeApi = getRouteApi("/_household/invite");

export function InviteMembersPage() {
  const household = householdRoute.useLoaderData();
  // The invite code is never kept on the device: it comes with the whole household, a moment
  // after the app opens, or once there's a connection
  if (household.whole) return <Invite household={household.whole} />;
  if (!household.offline) return <PageSkeleton />;
  return <NeedsConnection title="Invite people" householdName={household.name} />;
}

function Invite({ household }: { household: Household }) {
  const { user } = householdRoute.useRouteContext();
  const { created } = routeApi.useSearch();
  return (
    // Without the way back above it, the title keeps clear of the screen's edge
    <div className={cn(created && "pt-5 lg:pt-0")}>
      {!created && <BackLink to="/household" label="Household" />}
      <PageHeading title={created ? "Your household is ready" : "Invite people"}>
        Send the people you live with a link to {household.name}, or have them type the code after
        signing in.
      </PageHeading>

      <div className="mt-8">
        <InviteCodeCard household={household} viewerId={user.id} reveal={created} />
      </div>

      {/* Right after creating: the obvious next step, before the members list */}
      {created && (
        <Link to="/lists" className={cn(buttonVariants({ size: "xl" }), STRONG, "mt-4 w-full")}>
          Start your first list
          <ArrowRightIcon />
        </Link>
      )}

      <section className="mt-6">
        <GroupHeading>Already in {household.name}</GroupHeading>
        <Group>
          <HouseholdMembers members={household.members} currentUserId={user.id} />
        </Group>
      </section>
    </div>
  );
}
