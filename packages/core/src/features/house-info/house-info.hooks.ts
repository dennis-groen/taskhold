import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { houseInfoCommands } from "./house-info-commands.ts";
import { houseInfoQuery } from "./house-info.queries.ts";

export function useHouseInfo(viewerId: string) {
  const { data } = useSuspenseQuery(houseInfoQuery());
  return { ...data, ...houseInfoCommands(useQueryClient(), viewerId) };
}
