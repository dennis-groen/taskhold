import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";

import { AppShell } from "@/components/layout/AppShell.tsx";

export const Route = createFileRoute("/onboarding")({
  beforeLoad: ({ context }) => {
    if (!context.viewer.user) throw redirect({ to: "/" });
    return { user: context.viewer.user };
  },
  component: OnboardingLayout,
});

function OnboardingLayout() {
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
