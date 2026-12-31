import { useQuery, useQueryClient } from "@tanstack/react-query";

import { awayCommands, type AwayCommands } from "./away-commands.ts";
import type { Trip } from "./away.api.ts";
import { tripsQuery } from "./away.queries.ts";

export function useTrips(): Trip[] {
  return useQuery(tripsQuery()).data ?? [];
}

export function useAwayCommands(): AwayCommands {
  return awayCommands(useQueryClient());
}
