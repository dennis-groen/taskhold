import { createFileRoute } from "@tanstack/react-router";

import { NotFoundPage } from "@/components/NotFoundPage.tsx";

export const Route = createFileRoute("/_household/$")({
  component: NotFoundRoute,
});

function NotFoundRoute() {
  const { _splat: path = "" } = Route.useParams();
  return <NotFoundPage inHousehold={path.startsWith("household/")} />;
}
