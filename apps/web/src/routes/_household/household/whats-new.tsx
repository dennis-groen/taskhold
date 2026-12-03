import { createFileRoute } from "@tanstack/react-router";

import { WhatsNewPage } from "@/components/WhatsNewPage.tsx";

export const Route = createFileRoute("/_household/household/whats-new")({
  component: WhatsNewPage,
});
