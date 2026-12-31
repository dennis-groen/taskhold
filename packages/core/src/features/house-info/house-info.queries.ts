import { queryOptions } from "@tanstack/react-query";

import { fetchHouseInfo } from "./house-info.api.ts";

export const houseInfoKeys = {
  all: ["house-info"] as const,
  entries: () => [...houseInfoKeys.all, "entries"] as const,
};

export const houseInfoQuery = () =>
  queryOptions({
    queryKey: houseInfoKeys.entries(),
    queryFn: fetchHouseInfo,
  });
