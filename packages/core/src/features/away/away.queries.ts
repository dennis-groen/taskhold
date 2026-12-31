import { queryOptions } from "@tanstack/react-query";

import { fetchTrips } from "./away.api.ts";

export const awayKeys = {
  all: ["away"] as const,
  list: () => [...awayKeys.all, "list"] as const,
};

export const tripsQuery = () =>
  queryOptions({
    queryKey: awayKeys.list(),
    queryFn: fetchTrips,
  });
