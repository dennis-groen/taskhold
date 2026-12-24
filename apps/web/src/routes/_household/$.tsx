import { createFileRoute } from "@tanstack/react-router";

import { NotFoundPage } from "@/components/NotFoundPage.tsx";

// Any address that isn't a page. Inside the household's frame, so the tabs are still there.
export const Route = createFileRoute("/_household/$")({
  component: NotFoundRoute,
});

function NotFoundRoute() {
  const { _splat: path = "" } = Route.useParams();
  return <NotFoundPage inHousehold={path.startsWith("household/")} />;
}
