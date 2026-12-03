import { queryOptions } from "@tanstack/react-query";

import { fetchHouseInfo } from "./house-info.api.ts";

export const houseInfoKeys = {
  all: ["house-info"] as const,
  entries: () => [...houseInfoKeys.all, "entries"] as const,
};

// Changes from other members arrive through live updates, and React Query refetches when the
// window gets focus. Kept on the device with the other areas, so it opens without a connection
// (docs/adr/0003-house-info-is-kept-offline.md).
export const houseInfoQuery = () =>
  queryOptions({
    queryKey: houseInfoKeys.entries(),
    queryFn: fetchHouseInfo,
  });
