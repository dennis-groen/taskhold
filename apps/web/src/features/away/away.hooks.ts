import { useQuery, useQueryClient } from "@tanstack/react-query";

import { awayCommands, type AwayCommands } from "./away-commands.ts";
import type { Trip } from "./away.api.ts";
import { tripsQuery } from "./away.queries.ts";

/** The household's time away, soonest first; empty until it has loaded */
export function useTrips(): Trip[] {
  return useQuery(tripsQuery()).data ?? [];
}

/** Planning, changing, ending and cancelling time away (away-commands.ts) */
export function useAwayCommands(): AwayCommands {
  return awayCommands(useQueryClient());
}
