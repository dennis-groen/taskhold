import { createFileRoute, redirect } from "@tanstack/react-router";

import { AppShell } from "@/components/layout/AppShell.tsx";
import { GoogleSignInButton } from "@/features/auth/components/GoogleSignInButton.tsx";
import { InvitedElsewherePage } from "@/features/households/components/InvitedElsewherePage.tsx";
import {
  fetchCurrentHousehold,
  lookUpInvite,
} from "@taskhold/core/features/households/households.api.ts";
import { extractInviteCode } from "@taskhold/core/features/households/invite-code.ts";

export const Route = createFileRoute("/join/$code")({
  beforeLoad: ({ context, params }) => {
    const { user, household, demo } = context.viewer;
    if (!user) throw redirect({ to: "/" });
    const code = extractInviteCode(params.code);
    if (!household) throw redirect({ to: "/onboarding/join", search: { code } });
    return { user, household, code, inDemo: demo.endsAt !== null };
  },
  loader: async ({ context: { code, inDemo } }) => {
    if (inDemo) return { lookup: { status: "idle" as const }, invited: false };
    const [lookup, invited] = await Promise.all([
      lookUpInvite(code),
      fetchCurrentHousehold().then(
        ({ inviteCode }) => inviteCode === code,
        () => false,
      ),
    ]);
    return { lookup, invited };
  },
  component: InvitedElsewhereRoute,
});

function InvitedElsewhereRoute() {
  const { user, household, inDemo } = Route.useRouteContext();
  const { lookup, invited } = Route.useLoaderData();
  const { code } = Route.useParams();
  return (
    <AppShell>
      <InvitedElsewherePage
        lookup={lookup}
        mine={{ name: household.name, invited }}
        user={user}
        signIn={inDemo ? <GoogleSignInButton callbackURL={`/join/${code}`} /> : undefined}
      />
    </AppShell>
  );
}
