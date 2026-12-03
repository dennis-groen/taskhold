import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { houseInfoCommands } from "./house-info-commands.ts";
import { houseInfoQuery } from "./house-info.queries.ts";

/**
 * The household's House info, plus every change to it (house-info-commands.ts decides what each
 * sends and says). Changes show on screen straight away and are rolled back if the API rejects
 * them.
 */
export function useHouseInfo(viewerId: string) {
  const { data } = useSuspenseQuery(houseInfoQuery());
  return { ...data, ...houseInfoCommands(useQueryClient(), viewerId) };
}
