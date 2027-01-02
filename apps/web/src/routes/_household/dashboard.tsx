import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_household/dashboard")({
  beforeLoad: () => {
    throw redirect({ to: "/today", replace: true });
  },
});
