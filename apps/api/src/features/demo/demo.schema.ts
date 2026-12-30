import { z } from "zod";

export const housemateQuery = z.object({ does: z.enum(["add"]).optional() });
export type HousemateRequest = z.infer<typeof housemateQuery>;

export type DemoStatus = {
  available: boolean;
  endsAt: Temporal.Instant | null;
};

export type HousemateAction = {
  housemate: string;
  action: "ticked" | "added";
  item: string;
};
