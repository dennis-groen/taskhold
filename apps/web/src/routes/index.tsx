import { createFileRoute, redirect } from "@tanstack/react-router";

import { SignInPage } from "@/features/auth/components/SignInPage.tsx";
import { TryDemoButton } from "@/features/demo/components/TryDemoButton.tsx";
import { safeRedirect } from "@/features/auth/redirect.ts";
import { listYoureShopping } from "@taskhold/core/features/shopping/trips-now.ts";

export const Route = createFileRoute("/")({
  validateSearch: (search): { redirect?: string } => ({ redirect: safeRedirect(search.redirect) }),
  beforeLoad: ({ context, search }) => {
    const { user } = context.viewer;
    if (!user) return;
    if (search.redirect) throw redirect({ href: search.redirect, replace: true });
    const listId = listYoureShopping(context.queryClient, user.id);
    if (listId) throw redirect({ to: "/lists/$listId", params: { listId }, replace: true });
    throw redirect({ to: "/today", replace: true });
  },
  component: SignInRoute,
});

function SignInRoute() {
  const { viewer } = Route.useRouteContext();
  return <SignInPage demo={viewer.demo.available ? <TryDemoButton /> : undefined} />;
}
