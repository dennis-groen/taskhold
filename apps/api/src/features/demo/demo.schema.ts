// The feature's contract: request input and the shapes returned to clients
import { z } from "zod";

/**
 * What the visitor asks a housemate to do (POST /api/demo/housemate). Without `does`, they tick
 * something off, or add something when everything's ticked; `does=add` has them add something
 * whatever is left, so "added since you left" can be seen on a trip (`pnpm screenshots --scene`).
 * A query rather than a body, so apps that send no body keep working.
 */
export const housemateQuery = z.object({ does: z.enum(["add"]).optional() });
export type HousemateRequest = z.infer<typeof housemateQuery>;

/** What the app needs to know about the demo, on GET /api/viewer */
export type DemoStatus = {
  /** Whether this server offers the demo at all */
  available: boolean;
  /** When the visitor's demo is deleted; null when they aren't in one */
  endsAt: Temporal.Instant | null;
};

/** What a housemate just did when asked to (POST /api/demo/housemate) */
export type HousemateAction = {
  housemate: string;
  action: "ticked" | "added";
  item: string;
};
