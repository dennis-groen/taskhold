import { createFileRoute } from "@tanstack/react-router";

import { HouseInfoPage } from "@/features/house-info/components/HouseInfoPage.tsx";
import { houseInfoQuery } from "@taskhold/core/features/house-info/house-info.queries.ts";

export const Route = createFileRoute("/_household/household/info")({
  loader: ({ context }) => context.queryClient.query({ ...houseInfoQuery(), staleTime: "static" }),
  component: HouseInfoPage,
});
