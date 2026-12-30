import { createFileRoute, redirect } from "@tanstack/react-router";

import { InviteMembersPage } from "@/features/households/components/InviteMembersPage.tsx";

export const Route = createFileRoute("/_household/invite")({
  validateSearch: (search): { created?: boolean } => ({
    created: search.created === true ? true : undefined,
  }),
  beforeLoad: ({ context }) => {
    if (context.demoEndsAt) throw redirect({ to: "/household" });
  },
  component: InviteMembersPage,
});
